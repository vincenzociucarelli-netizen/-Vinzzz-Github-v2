// 🆕 03/12/2026 — Notifiche web (Web Push) per la versione web dell'app.
// Funziona su Chrome/Edge/Firefox (PC e Android). Su iPhone solo come PWA (iOS 16.4+).
import api from '../services/api';

export type PushState = 'loading' | 'unsupported' | 'denied' | 'subscribed' | 'off';

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function getRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  try {
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    if (reg) return reg;
    return await navigator.serviceWorker.getRegistration();
  } catch {
    return undefined;
  }
}

export async function getPushState(): Promise<PushState> {
  if (!isWebPushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  try {
    const reg = await getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) return 'subscribed';
  } catch {
    /* ignore */
  }
  return 'off';
}

export async function enableWebPush(): Promise<{ ok: boolean; error?: string }> {
  if (!isWebPushSupported()) {
    return { ok: false, error: 'Il tuo browser non supporta le notifiche web.' };
  }
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      return { ok: false, error: 'Permesso notifiche non concesso.' };
    }
    const reg = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    const { data } = await api.get('/push/vapid-public-key');
    const appServerKey = urlBase64ToUint8Array(data.publicKey);
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey,
      });
    }
    await api.post('/push/subscribe', { subscription: sub.toJSON() });
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Errore durante l\'attivazione.' };
  }
}

export async function disableWebPush(): Promise<void> {
  try {
    const reg = await getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) {
      await api.post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
      await sub.unsubscribe().catch(() => {});
    }
  } catch {
    /* ignore */
  }
}

export async function sendTestPush(): Promise<void> {
  await api.post('/push/test');
}
