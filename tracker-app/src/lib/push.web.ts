/**
 * Web Push for the web app (added to the iPhone Home Screen, iOS 16.4+).
 * The service worker (public/sw.js) shows each notification and opens its screen when tapped.
 * iOS only allows asking from a button press, and only in the Home Screen app, not in a Safari tab.
 */
import { useEffect, useState } from 'react';
import type { ApiClient } from '@life/api-client';
import type { PushState } from './push';

export type { PushState };

const SW_URL = '/app/sw.js';
/** Without the trailing slash, so /app itself is inside (the dashboard sends Service-Worker-Allowed: /app). */
const SW_SCOPE = '/app';

const supported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** Running as the Home Screen app (not a Safari tab). */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;
}

const isIos = () => typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent);

/** The service worker also shows notifications; register it as early as possible. */
export function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return Promise.resolve(null);
  return navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE }).catch((e) => {
    console.warn('Service worker registration failed', e);
    return null;
  });
}

function base64ToBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const b64 = (base64url + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export async function getPushState(): Promise<PushState> {
  if (isIos() && !isStandalone()) return 'install';
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission !== 'granted') return 'off';
  const reg = await navigator.serviceWorker.getRegistration(SW_SCOPE);
  return (await reg?.pushManager.getSubscription()) ? 'on' : 'off';
}

/**
 * Re-sends this browser's subscription to the API after sign-in. Never asks for permission
 * (iOS needs a button press for that: see enablePush).
 */
export async function registerForPush(api: ApiClient): Promise<string | null> {
  if (!supported()) return null;
  const reg = await registerServiceWorker();
  if (!reg || Notification.permission !== 'granted') return null;
  return subscribe(api, reg);
}

async function subscribe(api: ApiClient, reg: ServiceWorkerRegistration): Promise<string | null> {
  const { publicKey } = await api.pushTokens.webKey();
  if (!publicKey) {
    console.warn('Web push is not set up on the server (VAPID keys)');
    return null;
  }
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64ToBytes(publicKey) }));
  const token = JSON.stringify(sub.toJSON());
  await api.pushTokens.register({ token, platform: 'web', deviceName: isIos() ? 'iPhone (web app)' : 'Browser' });
  return token;
}

/** From a button press: ask for permission, subscribe and register this device. */
export async function enablePush(api: ApiClient): Promise<PushState> {
  const state = await getPushState();
  if (state === 'install' || state === 'unsupported' || state === 'denied') return state;
  const reg = await registerServiceWorker();
  if (!reg) return 'unsupported';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';
  await subscribe(api, await navigator.serviceWorker.ready);
  return getPushState();
}

/** The screen a tapped notification should open, sent by the service worker. */
export function useOpenedNotificationUrl(): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === 'open-url' && typeof e.data.url === 'string') setUrl(`${e.data.url}#${Date.now()}`);
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);
  return url?.split('#')[0];
}
