import Link from 'next/link';
import { Logo } from './Logo';

export function SiteHeader() {
  return (
    <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-4">
      <Link href="/" aria-label="incognitoU home"><Logo /></Link>
      <nav className="flex items-center gap-2">
        <Link href="/login" className="btn-ghost !px-4">Log in</Link>
        <Link href="/signup" className="btn-primary !px-4">Sign up</Link>
      </nav>
    </header>
  );
}

export function SiteFooter() {
  const contact = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  return (
    <footer className="mt-20 border-t border-line bg-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 md:flex-row md:items-start md:justify-between">
        <div className="max-w-sm space-y-3">
          <Logo size={30} />
          <p className="text-sm muted">An independent, student-run project. Not affiliated with or endorsed by any university.</p>
        </div>
        <nav className="flex flex-wrap gap-x-8 gap-y-3 text-sm font-semibold text-ink/80" aria-label="Footer">
          <Link href="/terms">Terms</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/appeal">Appeal a decision</Link>
          <Link href="/contact">Contact</Link>
          {contact && <a href={`mailto:${contact}`}>{contact}</a>}
        </nav>
      </div>
    </footer>
  );
}
