export function Logo({ size = 40 }: { size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/images/logo.svg" width={size} height={size} alt="" aria-hidden="true" />;
}
