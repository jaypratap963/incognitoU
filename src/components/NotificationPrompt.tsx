'use client';
import { useEffect, useState } from 'react';
import { Bell, Share, SquarePlus } from 'lucide-react';
import { usePush } from '@/lib/push/client';

/** Shown on every visit until notifications are on. Browsers don't allow forcing them, so we explain and make it one tap. */
export function NotificationPrompt() {
  const { state, enable } = usePush();
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(false);
  useEffect(() => setHidden(false), [state]);
  if (hidden || state === 'loading' || state === 'unsupported' || state === 'subscribed' || state === 'granted') return null;

  return (
    <section className="card flex gap-4 !border-iu-200 !bg-iu-50" aria-label="Turn on notifications">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-iu-700 text-white"><Bell size={20} aria-hidden="true" /></span>
      <div className="min-w-0 flex-1 space-y-2">
        <h2 className="text-base font-bold">Don’t miss your match</h2>
        {state === 'default' && (
          <>
            <p className="text-sm muted">Get a ping when a session starts, you’re matched, or someone wants to keep going. We never put message text in notifications.</p>
            <div className="flex gap-2">
              <button className="btn-primary !min-h-10 !px-4" disabled={busy} onClick={async () => { setBusy(true); await enable(); setBusy(false); }}>Turn on notifications</button>
              <button className="btn-ghost !min-h-10 !px-3" onClick={() => setHidden(true)}>Later</button>
            </div>
          </>
        )}
        {state === 'needs_install' && (
          <p className="text-sm muted">On iPhone, notifications work once incognitoU is on your Home Screen: tap <Share size={14} className="inline" aria-label="Share" /> then <strong>Add to Home Screen</strong> <SquarePlus size={14} className="inline" aria-hidden="true" />, open it from there, and come back to this banner.</p>
        )}
        {state === 'denied' && (
          <p className="text-sm muted">Notifications are blocked for this site. Open your browser’s site settings (the lock icon next to the address), allow notifications, then reload.</p>
        )}
      </div>
    </section>
  );
}
