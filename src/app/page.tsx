import Link from 'next/link';
import { Logo } from '@/components/Logo';

const PROMISES = [
  ['Verified students only', 'Sign in with a one-time code sent to your college email. We keep only a one-way hash of it.'],
  ['Names stay hidden', 'You chat as an alias like “Quiet Panda”. Real profiles show only if both of you tap Reveal.'],
  ['Text only', 'No photos, no links, no phone numbers. Just conversation.'],
  ['Leave any time', 'Skip, leave or block anyone with no explanation. Chats fade after 24 hours unless you both keep going.'],
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-10 px-5 pb-16 pt-[max(2rem,env(safe-area-inset-top))] md:max-w-2xl">
      <header className="flex items-center gap-3">
        <Logo size={44} />
        <span className="text-2xl font-black tracking-tight">incognitoU</span>
        <span className="ml-auto rounded-full bg-white/15 px-3 py-1 text-xs font-bold">Early preview</span>
      </header>

      <section aria-labelledby="hero" className="relative">
        <div className="rounded-[2.75rem] rounded-bl-md bg-white px-7 pb-9 pt-8 text-iu-800 shadow-2xl shadow-iu-950/40">
          <h1 id="hero" className="text-[2.75rem] font-black leading-[1.02] tracking-tight md:text-6xl">
            Say it like<br />nobody’s<br />watching.
          </h1>
          <p className="mt-4 max-w-[28ch] text-lg font-semibold text-iu-900/80">
            Short, anonymous text chats with verified students from your college. Evenings only.
          </p>
        </div>
        <span className="absolute -top-2 right-6 h-5 w-5 rounded-full bg-coral" aria-hidden="true" />
        <div className="mt-7 flex flex-wrap items-center gap-3">
          <Link href="/sign-in" className="btn-light">Sign in with college email</Link>
          <span className="text-sm font-semibold text-white/80">18+ only</span>
        </div>
      </section>

      <section aria-label="Girls first" className="overflow-hidden rounded-[2rem] shadow-xl shadow-iu-950/40">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/girls-first.webp" width={720} height={900} alt="Girls first. Here’s how we’re building incognitoU." className="h-auto w-full" />
      </section>
      <p className="-mt-4 text-base font-semibold text-white/90">
        Sessions are built girls-first: boys join in proportion to the girls who check in, so conversations stay balanced
        and nobody gets stuck in a crowd.
      </p>

      <section aria-label="How it works">
        <ul className="divide-y divide-white/15 rounded-[2rem] bg-white/10 px-6">
          {PROMISES.map(([title, body]) => (
            <li key={title} className="py-5">
              <h2 className="text-lg font-extrabold">{title}</h2>
              <p className="mt-1 text-white/85">{body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="overflow-hidden rounded-[2rem] shadow-xl shadow-iu-950/40">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/exam-week.webp" width={720} height={900} alt="A cozy study desk with a mug, headphones and a note that says: exam week, be kind to yourself." className="h-auto w-full" loading="lazy" />
      </section>

      <footer className="text-sm text-white/70">
        <p>No ads. No trackers. We never sell data.</p>
      </footer>
    </main>
  );
}
