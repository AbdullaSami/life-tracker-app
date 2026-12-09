import "server-only";
import { eq, inArray, sql } from "drizzle-orm";
import { schemas as S, type NotificationModule, type PushTokenInput } from "@life/domain";
import { getDb, schema } from "@/db";
import { getSettings } from "@/lib/settings";
import { sendNotification, WebPushError } from "web-push";
import { env } from "@/lib/env";

/**
 * Push notifications: to the iPhone app through the Expo push service, and to the web app
 * (added to the Home Screen) through Web Push. Each notification belongs to a module so
 * Settings can turn modules off.
 */

export interface PushNote {
  title: string;
  body: string;
  /** Screen the app opens when the notification is tapped, e.g. "/subscription/<id>" */
  url?: string;
}

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

/** Register (or refresh) this device's Expo push token. */
export async function registerPushToken(input: PushTokenInput): Promise<{ ok: true }> {
  const data = S.pushTokenInput.parse(input);
  const db = await getDb();
  await db
    .insert(schema.pushTokens)
    .values({ token: data.token, platform: data.platform, deviceName: data.deviceName ?? null })
    .onConflictDoUpdate({ target: schema.pushTokens.token, set: { platform: data.platform, deviceName: data.deviceName ?? null, lastSeenAt: sql`now()` } });
  return { ok: true };
}

export async function unregisterPushToken(token: string): Promise<void> {
  const db = await getDb();
  await db.delete(schema.pushTokens).where(eq(schema.pushTokens.token, token));
}

/** Public VAPID key the web app subscribes with, or null when web push is not set up. */
export function webPushPublicKey(): string | null {
  return env.VAPID_PUBLIC_KEY() ?? null;
}

function vapidSubject(): string {
  const subject = env.VAPID_SUBJECT();
  if (subject) return subject;
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return host ? `https://${host}` : "mailto:owner@example.invalid";
}

/** Web Push to each subscribed browser. Returns how many were sent and which subscriptions are gone. */
async function sendWebPush(subscriptions: string[], notes: PushNote[]): Promise<{ sent: number; gone: string[] }> {
  const publicKey = env.VAPID_PUBLIC_KEY();
  const privateKey = env.VAPID_PRIVATE_KEY();
  if (!publicKey || !privateKey || !subscriptions.length) return { sent: 0, gone: [] };
  const vapidDetails = { subject: vapidSubject(), publicKey, privateKey };
  let sent = 0;
  const gone: string[] = [];
  for (const token of subscriptions) {
    let subscription: { endpoint: string; keys: { p256dh: string; auth: string } };
    try {
      subscription = JSON.parse(token);
    } catch {
      gone.push(token);
      continue;
    }
    for (const n of notes) {
      try {
        await sendNotification(subscription, JSON.stringify({ title: n.title, body: n.body, url: n.url }), { vapidDetails, TTL: 86_400, urgency: "high", timeout: 10_000 });
        sent++;
      } catch (err) {
        // 404/410: the browser dropped the subscription (app removed, notifications off).
        if (err instanceof WebPushError && (err.statusCode === 404 || err.statusCode === 410)) {
          gone.push(token);
          break;
        }
        console.error("Web push failed", err instanceof WebPushError ? `${err.statusCode} ${err.body}` : err);
      }
    }
  }
  return { sent, gone };
}

/**
 * Send notes to every registered device, unless the module is turned off in Settings.
 * Never throws: a failed push must not fail the work that triggered it.
 */
export async function sendPush(module: NotificationModule, notes: PushNote[]): Promise<{ sent: number }> {
  if (!notes.length) return { sent: 0 };
  try {
    const settings = await getSettings();
    if (settings.notifications[module] === false) return { sent: 0 };
    const db = await getDb();
    const rows = await db.select({ token: schema.pushTokens.token, platform: schema.pushTokens.platform }).from(schema.pushTokens);
    if (!rows.length) return { sent: 0 };
    const tokens = rows.filter((r) => r.platform !== "web").map((r) => r.token);
    const web = await sendWebPush(
      rows.filter((r) => r.platform === "web").map((r) => r.token),
      notes,
    );

    const messages = tokens.flatMap((to) => notes.map((n) => ({ to, title: n.title, body: n.body, sound: "default", data: n.url ? { url: n.url } : {} })));
    const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json" };
    const accessToken = env.EXPO_ACCESS_TOKEN();
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

    let sent = web.sent;
    const gone = new Set<string>(web.gone);
    for (let i = 0; i < messages.length; i += 100) {
      const chunk = messages.slice(i, i + 100);
      const res = await fetch(EXPO_PUSH_URL, { method: "POST", headers, body: JSON.stringify(chunk), signal: AbortSignal.timeout(10_000) });
      if (!res.ok) {
        console.error(`Push failed: ${res.status} ${await res.text().catch(() => "")}`);
        continue;
      }
      const json = (await res.json()) as { data?: { status: string; details?: { error?: string } }[] };
      json.data?.forEach((ticket, j) => {
        if (ticket.status === "ok") sent++;
        else if (ticket.details?.error === "DeviceNotRegistered") gone.add(chunk[j]!.to);
      });
    }
    // The app was deleted or notifications turned off on that device: stop sending to it.
    if (gone.size) await db.delete(schema.pushTokens).where(inArray(schema.pushTokens.token, [...gone]));
    return { sent };
  } catch (err) {
    console.error("Push failed", err);
    return { sent: 0 };
  }
}
