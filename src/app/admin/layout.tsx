export const metadata = { title: 'Admin', robots: { index: false, follow: false } };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-3xl px-5 pb-16 pt-[max(2rem,env(safe-area-inset-top))]">{children}</div>;
}
