import "server-only";
import { and, count, eq, inArray, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { tierOf, type Tier } from "./market-tiers";

const NONE = "00000000-0000-0000-0000-000000000000";

/** Each seller's tier in this school, from settled sales and disputes decided for the buyer. */
export async function tiersFor(schoolId: string, sellerIds: string[]): Promise<Map<string, Tier>> {
  const ids = [...new Set(sellerIds)].concat(NONE);
  const since = new Date(Date.now() - 90 * 86400_000);
  const [settled, lost] = await Promise.all([
    db.select({ id: s.purchases.sellerId, n: count() }).from(s.purchases).where(and(eq(s.purchases.schoolId, schoolId), inArray(s.purchases.sellerId, ids), eq(s.purchases.state, "SETTLED"))).groupBy(s.purchases.sellerId),
    db.select({ id: s.purchases.sellerId, n: count(), recent: sql<number>`count(*) filter (where ${s.purchaseEvents.createdAt} > ${since})`.mapWith(Number) })
      .from(s.purchaseEvents).innerJoin(s.purchases, eq(s.purchases.id, s.purchaseEvents.purchaseId))
      // Counted once per order, and only where the buyer's win stood (an appeal that overturned it doesn't count).
      .where(and(eq(s.purchases.schoolId, schoolId), inArray(s.purchases.sellerId, ids), eq(s.purchaseEvents.to, "DISPUTE_RESOLVED_BUYER"), inArray(s.purchases.state, ["DISPUTE_RESOLVED_BUYER", "REFUND_INITIATED", "REFUNDED"]))).groupBy(s.purchases.sellerId),
  ]);
  const out = new Map<string, Tier>();
  for (const id of sellerIds) {
    const l = lost.find((x) => x.id === id);
    out.set(id, tierOf({ settled: settled.find((x) => x.id === id)?.n ?? 0, lostDisputes: l?.n ?? 0, lostRecent: l?.recent ?? 0 }));
  }
  return out;
}

export async function liveCount(schoolId: string, sellerId: string) {
  const [{ n }] = await db.select({ n: count() }).from(s.listings).where(and(eq(s.listings.schoolId, schoolId), eq(s.listings.sellerId, sellerId), inArray(s.listings.status, ["live", "pending_review"])));
  return n;
}

/** The states of this viewer's purchases of a listing, newest first, for deciding who may read a digital item. */
export async function buyerStates(listingId: string, buyerId: string) {
  const r = await db.select({ state: s.purchases.state }).from(s.purchases).where(and(eq(s.purchases.listingId, listingId), eq(s.purchases.buyerId, buyerId)));
  return r.map((x) => x.state as string);
}

