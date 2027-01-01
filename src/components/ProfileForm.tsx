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
  const toggle = (id: string) => setInterests((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length < MAX_INTERESTS ? [...c, id] : c));

  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null);
    const res = await fetch('/api/profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ intent, interests, firstName: firstName.trim() || null, about: about.trim() || null }) });
    const j = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
    setBusy(false); setMsg(j.ok ? 'Saved.' : j.message ?? 'Could not save.');
    if (j.ok) router.refresh();
  }

  return (
    <form onSubmit={save} className="card space-y-6">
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
        <legend className="label">Interests (up to {MAX_INTERESTS})</legend>
        <div className="flex flex-wrap gap-2">
          {INTERESTS.map((i) => <button type="button" key={i.id} aria-pressed={interests.includes(i.id)} onClick={() => toggle(i.id)} className={`chip ${interests.includes(i.id) ? 'chip-on' : ''}`}>{i.label}</button>)}
        </div>
      </fieldset>
      <div className="space-y-4 rounded-xl bg-iu-50 p-4">
        <p className="text-sm font-semibold text-iu-900">Shown only if you and a chat partner both tap Reveal. Both fields are optional.</p>
        <div><label htmlFor="fn" className="label">First name</label><input id="fn" className="field" maxLength={30} value={firstName} onChange={(e) => setFirstName(e.target.value)} /></div>
        <div><label htmlFor="ab" className="label">About you (140 characters)</label><textarea id="ab" className="field" rows={3} maxLength={140} value={about} onChange={(e) => setAbout(e.target.value)} /></div>
      </div>
      {msg && <p role="status" className="notice">{msg}</p>}
      <button className="btn-primary w-full" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
    </form>
  );
}
