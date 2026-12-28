'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { INTENTS, INTERESTS, MAX_INTERESTS } from '@/lib/domain/interests';

export function ProfileForm(props: { intent: string; interests: string[]; firstName: string; about: string }) {
  const router = useRouter();
  const [intent, setIntent] = useState(props.intent);
  const [interests, setInterests] = useState<string[]>(props.interests);
  const [firstName, setFirstName] = useState(props.firstName);
  const [about, setAbout] = useState(props.about);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const toggle = (id: string) =>
    setInterests((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length < MAX_INTERESTS ? [...c, id] : c));

  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null);
    const res = await fetch('/api/profile', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ intent, interests, firstName: firstName.trim() || null, about: about.trim() || null }),
    });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
    setBusy(false);
    setMsg(json.ok ? 'Saved.' : json.message ?? 'Could not save.');
    if (json.ok) router.refresh();
  }

  return (
    <form onSubmit={save} className="panel space-y-6">
      <fieldset>
        <legend className="label">I’m here to…</legend>
        <div className="space-y-2">
          {INTENTS.map((i) => (
            <label key={i.id} className={`flex cursor-pointer items-center rounded-2xl border-2 px-4 py-3 font-extrabold ${intent === i.id ? 'border-iu-800 bg-iu-50' : 'border-iu-200'}`}>
              <input type="radio" name="intent" className="mr-3 h-5 w-5 accent-iu-800" checked={intent === i.id} onChange={() => setIntent(i.id)} />{i.label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="label">Interests (up to {MAX_INTERESTS})</legend>
        <div className="flex flex-wrap gap-2">
          {INTERESTS.map((i) => {
            const on = interests.includes(i.id);
            return <button type="button" key={i.id} aria-pressed={on} onClick={() => toggle(i.id)}
              className={`rounded-full border-2 px-4 py-2 text-sm font-extrabold ${on ? 'border-iu-800 bg-iu-800 text-white' : 'border-iu-200 text-iu-800'}`}>{i.label}</button>;
          })}
        </div>
      </fieldset>
      <div className="space-y-4 rounded-2xl bg-iu-50 p-4">
        <p className="text-sm font-bold text-iu-800">Shown to someone only if you both tap Reveal. Both fields are optional.</p>
        <div>
          <label htmlFor="fn" className="label">First name</label>
          <input id="fn" className="field" maxLength={30} value={firstName} onChange={(e) => setFirstName(e.target.value)} />
        </div>
        <div>
          <label htmlFor="ab" className="label">About you (140 characters)</label>
          <textarea id="ab" className="field" rows={3} maxLength={140} value={about} onChange={(e) => setAbout(e.target.value)} />
        </div>
      </div>
      {msg && <p role="status" className="font-bold text-iu-800">{msg}</p>}
      <button className="btn-primary w-full" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
    </form>
  );
}
