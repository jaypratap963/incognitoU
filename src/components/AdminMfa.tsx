'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserSupabase } from '@/lib/supabase/browser';

export function AdminMfa() {
  const router = useRouter();
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabase();
    (async () => {
      const { data, error: e } = await supabase.auth.mfa.listFactors();
      if (e || !data) { setError('Could not load MFA status.'); return; }
      const verified = data.totp[0];
      if (verified) { setFactorId(verified.id); return; }
      // Clean up abandoned enrolments, then start a fresh one.
      for (const f of data.all) {
        if (f.factor_type === 'totp' && f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const enr = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `admin-${Date.now()}` });
      if (enr.error || !enr.data) { setError('Could not start MFA enrolment.'); return; }
      setFactorId(enr.data.id);
      setQr(enr.data.totp.qr_code);
      setSecret(enr.data.totp.secret);
    })();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!factorId) return;
    setBusy(true); setError(null);
    const supabase = createBrowserSupabase();
    const ch = await supabase.auth.mfa.challenge({ factorId });
    if (ch.error || !ch.data) { setBusy(false); setError('Challenge failed. Try again.'); return; }
    const v = await supabase.auth.mfa.verify({ factorId, challengeId: ch.data.id, code });
    if (v.error) { setBusy(false); setError('That code is wrong or expired.'); return; }
    router.replace('/admin');
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="panel space-y-5">
      {qr ? (
        <div className="space-y-3">
          <p className="font-bold">Scan this with an authenticator app (Google Authenticator, Aegis, 1Password…).</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="MFA QR code" width={192} height={192} className="mx-auto rounded-xl border-2 border-iu-100" />
          {secret && <p className="break-all text-center text-xs text-iu-800/80">Or enter this key: <code>{secret}</code></p>}
        </div>
      ) : (
        <p className="font-bold">Enter the 6-digit code from your authenticator app.</p>
      )}
      <div>
        <label htmlFor="mfa" className="label">Authenticator code</label>
        <input id="mfa" inputMode="numeric" maxLength={6} autoComplete="one-time-code" className="field text-center text-3xl font-black tracking-[0.4em]"
          value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
      </div>
      {error && <p role="alert" className="rounded-xl bg-coral/10 px-3 py-2 text-sm font-bold text-rose-700">{error}</p>}
      <button className="btn-primary w-full" disabled={busy || !factorId || code.length !== 6}>{busy ? 'Checking…' : 'Verify'}</button>
    </form>
  );
}
