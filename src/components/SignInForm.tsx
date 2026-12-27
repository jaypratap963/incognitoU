'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Purpose = 'user' | 'admin';

async function post(url: string, body: unknown) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; next?: string };
  return { status: res.status, json };
}

export function SignInForm({ purpose = 'user' }: { purpose?: Purpose }) {
  const router = useRouter();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [age, setAge] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function requestCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    const { json } = await post('/api/auth/otp/request', { email, purpose, ageConfirmed: purpose === 'user' ? age : undefined });
    setBusy(false);
    if (json.ok) { setStep('code'); return; }
    setError(json.message ?? 'Something went wrong. Try again.');
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    const { json } = await post('/api/auth/otp/verify', { email, code, purpose });
    if (json.ok && json.next) {
      router.replace(json.next);
      router.refresh();
      return;
    }
    setBusy(false);
    setError(json.message ?? 'Something went wrong. Try again.');
  }

  return (
    <div className="panel">
      {step === 'email' ? (
        <form onSubmit={requestCode} className="space-y-5" noValidate>
          <div>
            <label htmlFor="email" className="label">{purpose === 'admin' ? 'Admin email' : 'College email'}</label>
            <input id="email" type="email" inputMode="email" autoComplete="email" required className="field"
              placeholder={purpose === 'admin' ? 'you@example.com' : 'you@college.edu'} value={email}
              onChange={(e) => setEmail(e.target.value)} />
          </div>
          {purpose === 'user' && (
            <label className="flex cursor-pointer items-start gap-3 text-base font-semibold">
              <input type="checkbox" checked={age} onChange={(e) => setAge(e.target.checked)}
                className="mt-1 h-6 w-6 shrink-0 accent-iu-800" />
              <span>I’m 18 or older.</span>
            </label>
          )}
          {error && <p role="alert" className="rounded-xl bg-coral/10 px-3 py-2 text-sm font-bold text-rose-700">{error}</p>}
          <button className="btn-primary w-full" disabled={busy || !email || (purpose === 'user' && !age)}>
            {busy ? 'Sending…' : 'Send my code'}
          </button>
          <p className="text-sm text-iu-800/80">We keep only a one-way hash of your email, never the address itself.</p>
        </form>
      ) : (
        <form onSubmit={verify} className="space-y-5" noValidate>
          <div>
            <label htmlFor="code" className="label">6-digit code</label>
            <input id="code" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" required
              className="field text-center text-3xl font-black tracking-[0.4em]" value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus />
            <p className="mt-2 text-sm text-iu-800/80">Sent to {email}. It expires in 10 minutes.</p>
          </div>
          {error && <p role="alert" className="rounded-xl bg-coral/10 px-3 py-2 text-sm font-bold text-rose-700">{error}</p>}
          <button className="btn-primary w-full" disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Continue'}</button>
          <button type="button" className="w-full text-center text-sm font-bold text-iu-800 underline"
            onClick={() => { setStep('email'); setCode(''); setError(null); }}>
            Use a different email
          </button>
        </form>
      )}
    </div>
  );
}
