'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Gift, House, MessageCircle, User } from 'lucide-react';

const TABS = [
  { href: '/home', label: 'Home', icon: House },
  { href: '/chats', label: 'Chats', icon: MessageCircle },
  { href: '/rewards', label: 'Rewards', icon: Gift },
  { href: '/profile', label: 'Profile', icon: User },
] as const;

export function TabBar() {
  const path = usePathname();
  const [badge, setBadge] = useState(0);
  useEffect(() => {
    let stop = false;
    const load = async () => {
      if (document.visibilityState !== 'visible') return;
      const j = await fetch('/api/chats').then((r) => r.json()).catch(() => null);
      if (!stop && j?.ok) setBadge((j.requests?.length ?? 0) + (j.active ? 1 : 0));
    };
    load();
    const t = setInterval(load, 30_000);
    return () => { stop = true; clearInterval(t); };
  }, [path]);

  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 backdrop-blur pb-[env(safe-area-inset-bottom)]">
      <ul className="mx-auto flex max-w-md md:max-w-xl">
        {TABS.map((t) => {
          const on = path === t.href || path.startsWith(`${t.href}/`);
          return (
            <li key={t.href} className="flex-1">
              <Link href={t.href} aria-current={on ? 'page' : undefined}
                className={`relative flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold ${on ? 'text-iu-700' : 'text-ink/55'}`}>
                <span className="relative">
                  <t.icon size={22} strokeWidth={on ? 2.4 : 2} aria-hidden="true" />
                  {t.href === '/chats' && badge > 0 && <span className="absolute -right-2.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-coral px-1 text-[10px] font-bold text-white">{badge}</span>}
                </span>
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
