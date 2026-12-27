'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { GENDERS, INTENTS, INTERESTS, MAX_INTERESTS } from '@/lib/domain/interests';

export function OnboardingForm({ alias }: { alias: string }) {
  const router = useRouter();
  const [gender, setGender] = useState<string>('');
  const [intent, setIntent] = useState<string>('open');
  const [interests, setInterests] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggle(id: string) {
    setInterests((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length < MAX_INTERESTS ? [...cur, id] : cur));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    const res = await fetch('/api/onboarding', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gender, intent, interests }),
    });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; message?: string };
    if (json.ok || json.error === 'done') { router.replace('/lobby'); router.refresh(); return; }
    setBusy(false);
    setError(json.message ?? 'Could not save. Try again.');
  }

  return (
    <form onSubmit={submit} className="panel space-y-7">
      <p className="text-lg font-bold">Your alias is <span className="rounded-full bg-iu-100 px-3 py-1 text-iu-800">{alias}</span></p>

      <fieldset>
        <legend className="label">I am a…</legend>
        <div className="grid grid-cols-3 gap-2">
          {GENDERS.map((g) => (
            <label key={g.id} className={`cursor-pointer rounded-2xl border-2 px-2 py-3 text-center text-sm font-extrabold ${gender === g.id ? 'border-iu-800 bg-iu-800 text-white' : 'border-iu-200'}`}>
              <input type="radio" name="gender" value={g.id} className="sr-only" checked={gender === g.id} onChange={() => setGender(g.id)} />
              {g.label}
            </label>
          ))}
        </div>
        <p className="mt-2 text-sm text-iu-800/80">Used only to keep sessions balanced. It is never shown to anyone and can’t be changed later.</p>
      </fieldset>

      <fieldset>
        <legend className="label">I’m here to…</legend>
        <div className="space-y-2">
          {INTENTS.map((i) => (
            <label key={i.id} className={`flex cursor-pointer items-center rounded-2xl border-2 px-4 py-3 font-extrabold ${intent === i.id ? 'border-iu-800 bg-iu-50' : 'border-iu-200'}`}>
              <input type="radio" name="intent" value={i.id} className="mr-3 h-5 w-5 accent-iu-800" checked={intent === i.id} onChange={() => setIntent(i.id)} />
              {i.label}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="label">Pick up to {MAX_INTERESTS} interests</legend>
        <div className="flex flex-wrap gap-2">
          {INTERESTS.map((i) => {
            const on = interests.includes(i.id);
            return (
              <button type="button" key={i.id} aria-pressed={on} onClick={() => toggle(i.id)}
                className={`rounded-full border-2 px-4 py-2 text-sm font-extrabold ${on ? 'border-iu-800 bg-iu-800 text-white' : 'border-iu-200 text-iu-800'}`}>
                {i.label}
              </button>
            );
          })}
        </div>
      </fieldset>

      {error && <p role="alert" className="rounded-xl bg-coral/10 px-3 py-2 text-sm font-bold text-rose-700">{error}</p>}
      <button className="btn-primary w-full" disabled={busy || !gender}>{busy ? 'Saving…' : 'Save and continue'}</button>
    </form>
  );
}
