'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function AdminSessionTools() {
  const router = useRouter();
  const [minutes, setMinutes] = useState(60);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function run(body: unknown, okText: string) {
    setBusy(true); setMsg(null);
    const res = await fetch('/api/admin/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; result?: Record<string, number> };
    setBusy(false);
    setMsg(json.ok ? `${okText}${json.result ? ` (matched ${json.result.matched}, admitted ${json.result.admitted})` : ''}` : json.message ?? 'Failed.');
    router.refresh();
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="mins" className="label">Open a session now for (minutes)</label>
          <input id="mins" type="number" min={10} max={240} className="field w-32" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
        </div>
        <button className="btn-primary" disabled={busy} onClick={() => run({ action: 'open', minutes }, 'Session opened')}>Open session</button>
        <button className="btn bg-iu-100 text-iu-800" disabled={busy} onClick={() => run({ action: 'round' }, 'Round ran')}>Run matching round now</button>
      </div>
      {msg && <p role="status" className="font-bold text-iu-800">{msg}</p>}
    </div>
  );
}
