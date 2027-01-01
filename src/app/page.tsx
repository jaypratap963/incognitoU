import Link from 'next/link';
import { ShieldCheck, EyeOff, MessageSquareText, DoorOpen, Mail, CalendarClock, Sparkles, Gift, Flag } from 'lucide-react';
import { PhoneMock } from '@/components/PhoneMock';
import { SiteFooter, SiteHeader } from '@/components/SiteChrome';
import { createAdminClient } from '@/lib/supabase/admin';
import { getConfig } from '@/lib/rewards/service';

export const revalidate = 300;

async function prizeMax(): Promise<number | null> {
  try {
    const cfg = await getConfig(createAdminClient());
    return Math.max(...cfg.prize_table.map((p) => p.amount));
  } catch {
    return null; // never show a number we can't back up
  }
}

const STEPS = [
  { icon: Mail, title: 'Verify with your college email', body: 'One code to your inbox, then a password. Only verified students get in.' },
  { icon: CalendarClock, title: 'Check in for the evening session', body: 'Sessions run on set evenings. Tap “I’m in tonight” and we find your match.' },
  { icon: EyeOff, title: 'Chat as a random alias', body: 'You’re “Quiet Panda”, they’re someone else. Reveal names only if you both tap Reveal.' },
];

const FEATURES = [
  { icon: Sparkles, title: 'Girls-first sessions', body: 'Boys are let in alongside the girls who check in, so chats stay balanced and nobody is outnumbered.' },
  { icon: EyeOff, title: 'Anonymous by default', body: 'No profile photos, no real names. You decide if and when to reveal.' },
  { icon: MessageSquareText, title: 'Text only', body: 'No photos, links or phone numbers in chat. Just conversation.' },
  { icon: DoorOpen, title: 'Leave any time', body: 'Skip, leave or block in one tap. No explanation needed, and they won’t be told why.' },
  { icon: Flag, title: 'Report and review', body: 'One-tap report ends the chat at once. Filters and a review team handle the rest.' },
  { icon: ShieldCheck, title: 'Chats don’t pile up', body: 'Messages are deleted after 72 hours. Chats last 24 hours unless you both choose to keep going.' },
];

const FAQ = [
  ['Who can join?', 'Verified students aged 18 or over with an email address from an allowed college domain.'],
  ['Is it really anonymous?', 'Other students never see your name, email or photo. You appear as a random alias until you both tap Reveal.'],
  ['Why girls-first?', 'Sessions admit boys in proportion to the girls who check in. It keeps conversations balanced and the vibe comfortable.'],
  ['What if someone is rude?', 'Skip, leave, block or report in one tap. Reports are reviewed by people, and repeat offenders are suspended or banned.'],
  ['What does it cost?', 'Nothing. incognitoU is free to use.'],
  ['How do referral rewards work?', 'Invite classmates with your code. Once an invited friend has had a couple of good chats and a week has passed, you get a scratch card. Prizes include perks and cash. Rewards depend on weekly availability; see the Terms.'],
];

export default async function Home() {
  const campus = process.env.NEXT_PUBLIC_CAMPUS_NAME || 'your campus';
  const max = await prizeMax();
  return (
    <>
      <SiteHeader />
      <main>
        <section className="mx-auto grid w-full max-w-6xl items-center gap-12 px-5 pb-8 pt-8 md:grid-cols-[1.15fr_.85fr] md:pt-16">
          <div className="space-y-6">
            <p className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-3.5 py-1.5 text-sm font-semibold text-iu-800">
              <span className="h-2 w-2 rounded-full bg-coral" aria-hidden="true" />Made for students of {campus}
            </p>
            <h1 className="text-balance text-[2.6rem] font-extrabold leading-[1.04] md:text-6xl">
              Talk to someone new at {campus}. Without anyone knowing it’s you.
            </h1>
            <p className="max-w-xl text-lg muted">
              Short, anonymous text chats with verified students, scheduled for the evenings. Names stay hidden until you both say so.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Link href="/signup" className="btn-primary !px-7 !py-3.5 !text-base">Join with your college email</Link>
              <Link href="/login" className="btn-secondary !px-7 !py-3.5 !text-base">Log in</Link>
            </div>
            <p className="text-sm muted">18+ only · Free · Works in your browser, installable on your phone</p>
          </div>
          <div className="flex flex-col items-center gap-3">
            <PhoneMock />
            <p className="text-xs muted">Example conversation</p>
          </div>
        </section>

        <section className="mx-auto mt-16 max-w-6xl px-5" aria-labelledby="how">
          <h2 id="how" className="text-3xl font-extrabold md:text-4xl">How it works</h2>
          <ol className="mt-8 grid gap-4 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="card">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-iu-100 text-iu-800"><s.icon size={22} aria-hidden="true" /></span>
                <p className="mt-4 text-sm font-bold text-iu-700">Step {i + 1}</p>
                <h3 className="mt-1 text-lg font-bold">{s.title}</h3>
                <p className="mt-2 muted">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mx-auto mt-20 max-w-6xl px-5" aria-labelledby="why">
          <h2 id="why" className="text-3xl font-extrabold md:text-4xl">Built to feel comfortable</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="card">
                <f.icon size={22} className="text-iu-700" aria-hidden="true" />
                <h3 className="mt-3 text-lg font-bold">{f.title}</h3>
                <p className="mt-1.5 muted">{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto mt-20 max-w-6xl px-5" aria-labelledby="rewards">
          <div className="grid items-center gap-6 rounded-3xl bg-iu-900 p-8 text-white md:grid-cols-[1.3fr_.7fr] md:p-12">
            <div className="space-y-4">
              <h2 id="rewards" className="text-3xl font-extrabold md:text-4xl">Bring your friends. Get rewarded.</h2>
              <p className="max-w-lg text-iu-100">
                Share your code with classmates. When they’ve had a couple of good chats, you get a scratch card
                {max ? <> with prizes up to <strong className="text-white">₹{max}</strong></> : null} and perks like queue priority and trusted-only matching.
              </p>
              <Link href="/signup" className="btn bg-white text-iu-900 hover:bg-iu-50">Get your code</Link>
              <p className="text-xs text-iu-200">Rewards are limited each week and need your invited friend to complete real chats. See the Terms for details.</p>
            </div>
            <Gift size={96} className="mx-auto text-iu-300" aria-hidden="true" />
          </div>
        </section>

        <section className="mx-auto mt-20 max-w-3xl px-5" aria-labelledby="faq">
          <h2 id="faq" className="text-3xl font-extrabold md:text-4xl">Questions</h2>
          <div className="mt-6 divide-y divide-line rounded-2xl border border-line bg-white">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group px-5 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
                  {q}<span className="text-iu-700 transition group-open:rotate-45" aria-hidden="true">+</span>
                </summary>
                <p className="mt-3 muted">{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="mx-auto mt-20 max-w-3xl px-5 text-center">
          <h2 className="text-3xl font-extrabold md:text-4xl">Ready for tonight’s session?</h2>
          <Link href="/signup" className="btn-primary mt-6 !px-8 !py-3.5 !text-base">Join incognitoU</Link>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
