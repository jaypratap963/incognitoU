'use client';
import { useCallback, useEffect, useState } from 'react';

export type PushState = 'loading' | 'unsupported' | 'needs_install' | 'default' | 'denied' | 'granted' | 'subscribed';

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function toUint8(b64: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent);

async function registration(): Promise<ServiceWorkerRegistration | null> {
  const timeout = new Promise<null>((r) => setTimeout(() => r(null), 4000));
  return Promise.race([navigator.serviceWorker.ready, timeout]);
}

async function save(sub: PushSubscription) {
  const j = sub.toJSON();
  await fetch('/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: j.endpoint, keys: j.keys }) });
}

export function usePush() {
  const [state, setState] = useState<PushState>('loading');

  const refresh = useCallback(async () => {
    if (!KEY || !('serviceWorker' in navigator) || !('Notification' in window)) return setState('unsupported');
    if (isIos() && !isStandalone()) return setState('needs_install');
    if (!('PushManager' in window)) return setState('unsupported');
    if (Notification.permission === 'denied') return setState('denied');
    if (Notification.permission === 'default') return setState('default');
    const reg = await registration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) { await save(sub); return setState('subscribed'); } // keeps the server copy fresh
    setState('granted');
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  /** Must be called from a tap. Returns true when notifications are on. */
  const enable = useCallback(async (): Promise<boolean> => {
    if (!KEY) return false;
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { await refresh(); return false; }
    const reg = await registration();
    if (!reg) { await refresh(); return false; }
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toUint8(KEY) }));
    await save(sub);
    setState('subscribed');
    return true;
  }, [refresh]);

  const disable = useCallback(async () => {
    const reg = await registration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) {
      await fetch('/api/push/unsubscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) });
      await sub.unsubscribe();
    }
    await refresh();
  }, [refresh]);

  return { state, enable, disable };
}
