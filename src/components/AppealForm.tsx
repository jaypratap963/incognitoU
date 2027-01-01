'use client';
import { useState } from 'react';

export function AppealForm() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    const res = await fetch('/api/appeal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, message }) });
    const j = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
    setBusy(false);
    if (j.ok) setDone(true); else setError(j.message ?? 'Something went wrong.');
  }
  if (done) return <p className="notice">Thanks. We’ve received your appeal and a reviewer will look at it.</p>;
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div><label htmlFor="e" className="label">Email you signed up with</label><input id="e" type="email" required className="field" value={email} onChange={(ev) => setEmail(ev.target.value)} /></div>
      <div><label htmlFor="m" className="label">What happened?</label><textarea id="m" rows={5} maxLength={1000} required className="field" value={message} onChange={(ev) => setMessage(ev.target.value)} /></div>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="btn-primary w-full" disabled={busy || !email || message.trim().length < 10}>{busy ? 'Sending…' : 'Send appeal'}</button>
    </form>
  );
}
