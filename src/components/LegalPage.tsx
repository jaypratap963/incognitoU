import { SiteFooter, SiteHeader } from './SiteChrome';

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl px-5 py-10">
        <h1 className="text-4xl font-extrabold">{title}</h1>
        <p className="mt-2 text-sm muted">Last updated {updated}</p>
        <div className="mt-8 space-y-6 text-[15.5px] leading-relaxed text-ink/85 [&_h2]:mb-2 [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-ink [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_ul]:space-y-1.5 [&_a]:font-semibold [&_a]:text-iu-700 [&_a]:underline">
          {children}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
