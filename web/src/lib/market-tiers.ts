/** Seller tiers and digital items for the marketplace (C-EDU-073). Pure, so they can be tested. */

export type Tier = "new" | "trusted" | "top" | "watch";
export const TIER_LABEL: Record<Tier, string> = { new: "New seller", trusted: "Trusted seller", top: "Top seller", watch: "Under watch" };
/** The tier others may see: a seller under watch shows no tier to buyers (their listings are checked before going live). */
export const shownTier = (tier: Tier, viewer: string, sellerId: string, manager: boolean): Tier | "" => (tier === "watch" && !manager && viewer !== sellerId ? "" : tier);
/** Live listings a seller may have at once, by tier. */
export const LIVE_LIMIT: Record<Tier, number> = { new: 5, trusted: 20, top: 50, watch: 3 };

export type SellerHistory = { settled: number; lostDisputes: number; lostRecent: number };

/**
 * A seller's tier from their history in this school: settled sales, disputes the school decided for the buyer,
 * and how many of those were in the last 90 days.
 * Two or more lost disputes in 90 days puts an adult seller's listings back through review.
 */
export function tierOf(h: SellerHistory): Tier {
  if (h.lostRecent >= 2) return "watch";
  const lostShare = h.settled + h.lostDisputes ? h.lostDisputes / (h.settled + h.lostDisputes) : 0;
  if (h.settled >= 20 && lostShare <= 0.05) return "top";
  if (h.settled >= 3 && lostShare <= 0.1) return "trusted";
  return "new";
}

/** Whether a new listing goes live or waits for review: students always wait; adults wait only while under review. */
export const needsReview = (studentReview: boolean, tier: Tier) => studentReview || tier === "watch";

export const DIGITAL_MAX = 20_000;
export const DIGITAL_STOCK = 1000;

/** Who may read a digital item's content: its seller, a marketplace manager, or a buyer whose payment went through. */
export function mayReadDigital(viewer: string, sellerId: string, manager: boolean, buyerStates: string[]): boolean {
  if (viewer === sellerId || manager) return true;
  return buyerStates.some((s) => ["CAPTURED", "DELIVERY_CONFIRMED", "SETTLED", "DISPUTED", "DISPUTE_RESOLVED_SELLER"].includes(s));
}
