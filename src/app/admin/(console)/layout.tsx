import Link from 'next/link';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { createAdminClient } from '@/lib/supabase/admin';
import { Logo } from '@/components/Logo';

const LINKS = [
  ['/admin', 'Dashboard'], ['/admin/reports', 'Reports'], ['/admin/users', 'Users'], ['/admin/appeals', 'Appeals'],
  ['/admin/payouts', 'Payouts'], ['/admin/rewards', 'Rewards'], ['/admin/filters', 'Filters'], ['/admin/audit', 'Audit log'],
] as const;

export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  const db = createAdminClient();
  const [{ count: reports }, { count: appeals }, { count: payouts }] = await Promise.all([
    db.from('reports').select('*', { count: 'exact', head: true }).eq('status', 'open'),
    db.from('appeals').select('*', { count: 'exact', head: true }).eq('status', 'open'),
    db.from('reward_cards').select('*', { count: 'exact', head: true }).eq('state', 'claimed'),
  ]);
  const badge: Record<string, number | null> = { '/admin/reports': reports, '/admin/appeals': appeals, '/admin/payouts': payouts };
  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3">
          <Link href="/admin"><Logo size={30} /></Link>
          <nav className="flex flex-1 flex-wrap gap-1 text-sm font-semibold" aria-label="Admin">
            {LINKS.map(([href, label]) => (
              <Link key={href} href={href} className="rounded-lg px-3 py-1.5 text-ink/75 hover:bg-iu-50">
                {label}{badge[href] ? <span className="ml-1.5 rounded-full bg-coral px-1.5 py-0.5 text-[11px] text-white">{badge[href]}</span> : null}
              </Link>
            ))}
          </nav>
          <form action="/api/auth/signout" method="post"><button className="btn-ghost !min-h-9 !px-3">Log out</button></form>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-8">{children}</main>
    </div>
  );
}
