'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Eye, EyeOff } from 'lucide-react';

type Purpose = 'user' | 'admin';

async function post(url: string, body: unknown) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; error?: string; next?: string };
}

function PasswordField({ id, label, value, onChange, autoComplete }: { id: string; label: string; value: string; onChange: (v: string) => void; autoComplete: string }) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <div className="relative">
        <input id={id} type={show ? 'text' : 'password'} className="field pr-12" value={value} autoComplete={autoComplete}
          onChange={(e) => onChange(e.target.value)} required />
        <button type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow((s) => !s)}
          className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-ink/50 hover:bg-iu-50">
          {show ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </div>
  );
}

function Err({ text }: { text: string | null }) {
  return text ? <p role="alert" className="error">{text}</p> : null;
}

export function LoginForm({ purpose = 'user', onForgot }: { purpose?: Purpose; onForgot?: () => void }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errCode, setErrCode] = useState<string | undefined>();

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    const j = await post('/api/auth/login', { email, password, purpose });
    if (j.ok && j.next) { router.replace(j.next); router.refresh(); return; }
    setBusy(false); setError(j.message ?? 'Something went wrong.'); setErrCode(j.error);
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div>
        <label htmlFor="email" className="label">{purpose === 'admin' ? 'Admin email' : 'College email'}</label>
        <input id="email" type="email" inputMode="email" autoComplete="username" required className="field" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <PasswordField id="password" label="Password" value={password} onChange={setPassword} autoComplete="current-password" />
      <Err text={error} />
      {errCode === 'banned' && <p className="text-sm"><Link className="font-semibold text-iu-700 underline" href="/appeal">Appeal this decision</Link></p>}
      <button className="btn-primary w-full" disabled={busy || !email || !password}>{busy ? 'Logging in…' : 'Log in'}</button>
      <div className="flex items-center justify-between text-sm">
        {onForgot
          ? <button type="button" onClick={onForgot} className="font-semibold text-iu-700 hover:underline">Forgot password or first time?</button>
          : <Link href="/reset" className="font-semibold text-iu-700 hover:underline">Forgot password?</Link>}
        {purpose === 'user' && <Link href="/signup" className="font-semibold text-iu-700 hover:underline">Create account</Link>}
      </div>
    </form>
  );
}

export function SignupForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [age, setAge] = useState(false);
  const [ref, setRef] = useState((params.get('ref') ?? '').toUpperCase());
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    const j = await post('/api/auth/signup/start', { email, ageConfirmed: age, referralCode: ref || undefined });
    setBusy(false);
    if (j.ok) setStep('code'); else setError(j.message ?? 'Something went wrong.');
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault(); setError(null);
    if (password !== confirm) { setError('The two passwords don’t match.'); return; }
    setBusy(true);
    const j = await post('/api/auth/signup/verify', { email, code, password, referralCode: ref || undefined });
    if (j.ok && j.next) { router.replace(j.next); router.refresh(); return; }
    setBusy(false); setError(j.message ?? 'Something went wrong.');
  }

  if (step === 'email') {
    return (
      <form onSubmit={start} className="space-y-4" noValidate>
        <div>
          <label htmlFor="email" className="label">College email</label>
          <input id="email" type="email" inputMode="email" autoComplete="email" required className="field" placeholder="you@college.edu" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label htmlFor="ref" className="label">Referral code <span className="font-normal muted">(optional)</span></label>
          <input id="ref" className="field uppercase tracking-widest" maxLength={6} value={ref} onChange={(e) => setRef(e.target.value.toUpperCase())} />
        </div>
        <label className="flex cursor-pointer items-start gap-3 text-[15px] font-medium">
          <input type="checkbox" checked={age} onChange={(e) => setAge(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-iu-700" />
          <span>I’m 18 or older and I agree to the <Link href="/terms" className="font-semibold text-iu-700 underline">Terms</Link> and <Link href="/privacy" className="font-semibold text-iu-700 underline">Privacy Policy</Link>.</span>
        </label>
        <Err text={error} />
        <button className="btn-primary w-full" disabled={busy || !email || !age}>{busy ? 'Sending…' : 'Send my code'}</button>
        <p className="text-sm muted">Already have an account? <Link href="/login" className="font-semibold text-iu-700 hover:underline">Log in</Link></p>
      </form>
    );
  }
  return (
    <form onSubmit={verify} className="space-y-4" noValidate>
      <p className="notice">We sent a 6-digit code to {email}. It expires in 10 minutes. This is the only time we’ll email you a code.</p>
      <div>
        <label htmlFor="code" className="label">6-digit code</label>
        <input id="code" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" required className="field text-center text-2xl font-bold tracking-[0.35em]"
          value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus />
      </div>
      <PasswordField id="pw" label="Create a password" value={password} onChange={setPassword} autoComplete="new-password" />
      <PasswordField id="pw2" label="Confirm password" value={confirm} onChange={setConfirm} autoComplete="new-password" />
      <p className="text-sm muted">At least 8 characters. Avoid common passwords.</p>
      <Err text={error} />
      <button className="btn-primary w-full" disabled={busy || code.length !== 6 || !password}>{busy ? 'Creating account…' : 'Create account'}</button>
      <button type="button" className="w-full text-sm font-semibold text-iu-700 hover:underline" onClick={() => { setStep('email'); setCode(''); setError(null); }}>Use a different email</button>
    </form>
  );
}

export function ResetForm({ purpose = 'user' }: { purpose?: Purpose }) {
  const router = useRouter();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    const j = await post('/api/auth/reset/start', { email, purpose });
    setBusy(false);
    if (j.ok) setStep('code'); else setError(j.message ?? 'Something went wrong.');
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault(); setError(null);
    if (password !== confirm) { setError('The two passwords don’t match.'); return; }
    setBusy(true);
    const j = await post('/api/auth/reset/verify', { email, code, password, purpose });
    if (j.ok && j.next) { router.replace(j.next); router.refresh(); return; }
    setBusy(false); setError(j.message ?? 'Something went wrong.');
  }

  if (step === 'email') {
    return (
      <form onSubmit={start} className="space-y-4" noValidate>
        <p className="muted">Enter your email. If an account exists, we’ll send a code so you can set a new password.</p>
        <div>
          <label htmlFor="email" className="label">{purpose === 'admin' ? 'Admin email' : 'College email'}</label>
          <input id="email" type="email" inputMode="email" autoComplete="email" required className="field" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <Err text={error} />
        <button className="btn-primary w-full" disabled={busy || !email}>{busy ? 'Sending…' : 'Send code'}</button>
      </form>
    );
  }
  return (
    <form onSubmit={verify} className="space-y-4" noValidate>
      <p className="notice">If that email has an account, a code is on its way to {email}.</p>
      <div>
        <label htmlFor="code" className="label">6-digit code</label>
        <input id="code" inputMode="numeric" maxLength={6} autoComplete="one-time-code" required className="field text-center text-2xl font-bold tracking-[0.35em]"
          value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus />
      </div>
      <PasswordField id="pw" label="New password" value={password} onChange={setPassword} autoComplete="new-password" />
      <PasswordField id="pw2" label="Confirm new password" value={confirm} onChange={setConfirm} autoComplete="new-password" />
      <Err text={error} />
      <button className="btn-primary w-full" disabled={busy || code.length !== 6 || !password}>{busy ? 'Saving…' : 'Set password and log in'}</button>
    </form>
  );
}
