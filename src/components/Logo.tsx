export function Logo({ size = 36, withName = true }: { size?: number; withName?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/logo.svg" width={size} height={size} alt="" aria-hidden="true" />
      {withName && <span className="font-display text-xl font-extrabold tracking-tight text-ink">incognito<span className="text-iu-700">U</span></span>}
    </span>
  );
}
