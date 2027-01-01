'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { GENDERS, INTENTS, INTERESTS, MAX_INTERESTS } from '@/lib/domain/interests';

export function OnboardingForm({ alias }: { alias: string }) {
  const router = useRouter();
  const [gender, setGender] = useState('');
  const [intent, setIntent] = useState('open');
  const [interests, setInterests] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (id: string) => setInterests((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length < MAX_INTERESTS ? [...c, id] : c));

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    const res = await fetch('/api/onboarding', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender, intent, interests }) });
    const j = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; message?: string };
    if (j.ok || j.error === 'done') { router.replace('/home'); router.refresh(); return; }
    setBusy(false); setError(j.message ?? 'Could not save. Try again.');
  }

  return (
    <form onSubmit={submit} className="space-y-7">
      <p className="notice">Your alias is <strong>{alias}</strong>. It’s the only name other students see.</p>
      <fieldset>
        <legend className="label">I am a…</legend>
        <div className="grid grid-cols-3 gap-2">
          {GENDERS.map((g) => (
            <label key={g.id} className={`cursor-pointer rounded-xl border px-2 py-3 text-center text-sm font-semibold ${gender === g.id ? 'border-iu-700 bg-iu-700 text-white' : 'border-line bg-white'}`}>
              <input type="radio" name="gender" value={g.id} className="sr-only" checked={gender === g.id} onChange={() => setGender(g.id)} />{g.label}
            </label>
          ))}
        </div>
        <p className="mt-2 text-sm muted">Used only to keep sessions balanced. Never shown to anyone, and can’t be changed later.</p>
      </fieldset>
      <fieldset>
        <legend className="label">I’m here to…</legend>
        <div className="space-y-2">
          {INTENTS.map((i) => (
            <label key={i.id} className={`flex cursor-pointer items-center rounded-xl border px-4 py-3 font-semibold ${intent === i.id ? 'border-iu-600 bg-iu-50' : 'border-line bg-white'}`}>
              <input type="radio" name="intent" className="mr-3 h-5 w-5 accent-iu-700" checked={intent === i.id} onChange={() => setIntent(i.id)} />{i.label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="label">Pick up to {MAX_INTERESTS} interests</legend>
        <div className="flex flex-wrap gap-2">
          {INTERESTS.map((i) => (
            <button type="button" key={i.id} aria-pressed={interests.includes(i.id)} onClick={() => toggle(i.id)} className={`chip ${interests.includes(i.id) ? 'chip-on' : ''}`}>{i.label}</button>
          ))}
        </div>
      </fieldset>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="btn-primary w-full" disabled={busy || !gender}>{busy ? 'Saving…' : 'Save and continue'}</button>
    </form>
  );
}
