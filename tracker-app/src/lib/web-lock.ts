/**
 * Face ID lock for the web app, with WebAuthn: turning it on creates a key on this iPhone
 * (it asks for Face ID); unlocking asks Face ID to use that key. Like the iPhone app's lock,
 * it guards this device's screen; your data is protected by your sign-in.
 */
const KEY = 'life.lock.credential';

const toB64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

export function webLockSupported(): boolean {
  return typeof window !== 'undefined' && !!window.PublicKeyCredential && !!navigator.credentials;
}

/** True when this device has a platform authenticator (Face ID, Touch ID). */
export async function webLockAvailable(): Promise<boolean> {
  if (!webLockSupported()) return false;
  return PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false);
}

export function webLockOn(): boolean {
  return typeof localStorage !== 'undefined' && !!localStorage.getItem(KEY);
}

/** From a button press: create the lock key (asks for Face ID). */
export async function turnWebLockOn(): Promise<void> {
  const cred = (await navigator.credentials.create({
    publicKey: {
      rp: { name: 'Life', id: location.hostname },
      user: { id: random(16), name: 'Life app lock', displayName: 'Life app lock' },
      challenge: random(32),
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error('Face ID was not set up');
  localStorage.setItem(KEY, toB64(cred.rawId));
}

export function turnWebLockOff(): void {
  localStorage.removeItem(KEY);
}

/** Ask Face ID. Resolves true when it matched. */
export async function unlockWithFaceId(): Promise<boolean> {
  const id = localStorage.getItem(KEY);
  if (!id) return true;
  try {
    const result = await navigator.credentials.get({
      publicKey: {
        challenge: random(32),
        rpId: location.hostname,
        allowCredentials: [{ type: 'public-key', id: fromB64(id), transports: ['internal'] }],
        userVerification: 'required',
        timeout: 60_000,
      },
    });
    return !!result;
  } catch {
    return false;
  }
}
