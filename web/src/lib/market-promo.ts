/** Promoted listings (C-EDU-074). Pure rules; no database. */
export const PROMO_MAX_PRICE = 100_000;
export const PROMO_MAX_DAYS = 30;
/** At most this many listings promoted at once in a school, so promotion stays worth something and the page isn't all adverts. */
export const PROMO_SLOTS = 6;

export type PromoSettings = { promoPrice: number; promoDays: number };

/** The school's promotion offer, or null when it's switched off. */
export function promoOffer(s: Partial<PromoSettings> | undefined | null): PromoSettings | null {
  if (!s || !s.promoPrice || s.promoPrice <= 0 || !s.promoDays || s.promoDays <= 0) return null;
  return { promoPrice: Math.round(s.promoPrice), promoDays: Math.round(s.promoDays) };
}

export const isPromoted = (l: { promotedUntil: Date | null }, now = new Date()) => !!l.promotedUntil && l.promotedUntil > now;

/** Who may promote a listing, and why not. */
export function promoRefusal(o: { offer: PromoSettings | null; sellerAge: number | null; status: string; promoted: boolean; slotsTaken: number; balance: number; frozen: boolean }): string | null {
  if (!o.offer) return "The school hasn't switched promoted listings on.";
  if (o.sellerAge != null && o.sellerAge < 18) return "Students under 18 can't pay to promote listings.";
  if (o.status !== "live") return "Only a live listing can be promoted.";
  if (o.promoted) return "This listing is already promoted.";
  if (o.slotsTaken >= PROMO_SLOTS) return `All ${PROMO_SLOTS} promoted places are taken. Try again when one ends.`;
  if (o.frozen) return "Your wallet is frozen.";
  if (o.balance < o.offer.promoPrice) return "Not enough money in your wallet for the promotion.";
  return null;
}

/** Promoted listings first (the one ending soonest last among them), then the rest in their order. */
export function promotedFirst<T extends { promotedUntil: Date | null }>(rows: T[], now = new Date()): T[] {
  const p = rows.filter((l) => isPromoted(l, now)), rest = rows.filter((l) => !isPromoted(l, now));
  return [...p, ...rest];
}
