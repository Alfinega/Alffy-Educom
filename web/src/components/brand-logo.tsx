/**
 * The official Alffy (Alfinega) emblem, used as EDUCOM's logo for now.
 * Source: the brand kit on alfinega.com (public/brand in Alfinega/officialwebsite). Don't recolour or stretch it.
 */
export function BrandLogo({ size = 36, className = "" }: { size?: number; className?: string }) {
  // A plain <img>: the file is a tiny SVG, so the image optimiser has nothing to do.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/brand/alffy-icon.svg" alt="" width={size} height={size} className={`shrink-0 ${className}`} aria-hidden />;
}
