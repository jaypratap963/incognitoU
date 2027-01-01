'use client';
import { useState } from 'react';
import { usePush } from '@/lib/push/client';

type Prefs = { session: boolean; match: boolean; message: boolean; keep: boolean; rewards: boolean };
const LABELS: [keyof Prefs, string][] = [
  ['session', 'Session reminders'], ['match', 'You’ve been matched'], ['message', 'New messages'], ['keep', 'Keep-going requests'], ['rewards', 'Rewards'],
];

export function NotificationSettings({ initial }: { initial: Prefs }) {
  const { state, enable, disable } = usePush();
  const [prefs, setPrefs] = useState<Prefs>(initial);
  const [busy, setBusy] = useState(false);

  async function toggle(k: keyof Prefs) {
    const next = { ...prefs, [k]: !prefs[k] };
    setPrefs(next);
    await fetch('/api/push/prefs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(next) });
  }
  const on = state === 'subscribed';
  return (
    <section className="card space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div><h2 className="text-lg font-bold">Notifications</h2>
          <p className="text-sm muted">{on ? 'On for this device.' : state === 'unsupported' ? 'Not available in this browser.' : state === 'needs_install' ? 'Add the app to your Home Screen first.' : state === 'denied' ? 'Blocked in your browser settings.' : 'Off for this device.'}</p></div>
        {(state === 'default' || state === 'granted' || on) && (
          <button className={on ? 'btn-secondary' : 'btn-primary'} disabled={busy} onClick={async () => { setBusy(true); if (on) await disable(); else await enable(); setBusy(false); }}>{on ? 'Turn off' : 'Turn on'}</button>
        )}
      </div>
      <ul className="divide-y divide-line">
        {LABELS.map(([k, label]) => (
          <li key={k} className="flex items-center justify-between py-2.5">
            <span className="text-[15px] font-medium">{label}</span>
            <button role="switch" aria-checked={prefs[k]} aria-label={label} onClick={() => toggle(k)}
              className={`relative h-6 w-11 rounded-full transition ${prefs[k] ? 'bg-iu-700' : 'bg-ink/20'}`}>
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${prefs[k] ? 'left-[22px]' : 'left-0.5'}`} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
