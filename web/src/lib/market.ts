import "server-only";
import { and, eq, inArray, isNotNull, isNull, lt, or } from "drizzle-orm";
import { db, schema as s, type Tx } from "@/db";
import { UserError } from "./errors";
import { AUTO_CONFIRM_HOURS, canMove, SELLER_RESPONSE_HOURS, type PurchaseState } from "./community-rules";
import { ensureWallet, post } from "./wallet";
import { APPEAL_DECIDE_DAYS, APPEAL_HOURS, sweepStep } from "./market-appeal";

type Purchase = typeof s.purchases.$inferSelect;
type By = { id: string | null; role: string };

/** Move a purchase one step, logging the event. Refuses skipped or backward steps. */
export async function move(tx: Tx, p: Purchase, to: PurchaseState, by: By, note?: string) {
  if (!canMove(p.state, to)) throw new UserError(`A purchase can't go from ${p.state} to ${to}.`);
  const [r] = await tx.update(s.purchases).set({ state: to }).where(and(eq(s.purchases.id, p.id), eq(s.purchases.state, p.state))).returning();
  if (!r) throw new UserError("Someone else just changed this purchase. Refresh and try again.");
  await tx.insert(s.purchaseEvents).values({ purchaseId: p.id, from: p.state, to, by: by.id, note: note ?? null });
  return r;
}

/** Buyer's money goes into escrow. Caller has locked and checked the buyer's wallet. */
export async function capture(tx: Tx, p: Purchase, buyerWalletId: string, by: By) {
  const a = await move(tx, p, "AUTHORISED", by);
  await post(tx, [
    { account: "wallet", walletId: buyerWalletId, amount: -p.amount, category: "escrow_hold" },
    { account: "escrow", amount: p.amount, category: "escrow_hold" },
  ], { memo: "Held in escrow", by: by.id, role: by.role, purchaseId: p.id });
  return move(tx, a, "CAPTURED", by, "Paid from wallet, held in escrow");
}

/** A digital item is delivered the moment it's paid for (C-EDU-073): the buyer can read it, and the 48-hour window to raise a problem starts. */
export async function deliverDigital(tx: Tx, p: Purchase, byId: string | null) {
  const [l] = await tx.select({ kind: s.listings.kind }).from(s.listings).where(eq(s.listings.id, p.listingId));
  if (l?.kind !== "digital") return false;
  await tx.update(s.purchases).set({ handedOverAt: new Date() }).where(eq(s.purchases.id, p.id));
  await tx.insert(s.purchaseEvents).values({ purchaseId: p.id, from: p.state, to: p.state, by: byId, note: "Digital item delivered" });
  return true;
}

/** Escrow pays the seller, less the platform fee. */
export async function settle(tx: Tx, p: Purchase, by: By, note?: string) {
  const seller = await ensureWallet(p.sellerId, p.schoolId, tx);
  await post(tx, [
    { account: "escrow", amount: -p.amount, category: "escrow_release" },
    { account: "wallet", walletId: seller.id, amount: p.amount - p.fee, category: "escrow_release" },
    { account: "platform_fees", amount: p.fee, category: "fee" },
  ], { memo: "Released to seller", by: by.id, role: by.role, purchaseId: p.id });
  return move(tx, p, "SETTLED", by, note);
}

/** Escrow goes back to the buyer in full. */
export async function refund(tx: Tx, p: Purchase, by: By) {
  const buyer = await ensureWallet(p.buyerId, p.schoolId, tx);
  await post(tx, [
    { account: "escrow", amount: -p.amount, category: "refund" },
    { account: "wallet", walletId: buyer.id, amount: p.amount, category: "refund" },
  ], { memo: "Refunded to buyer", by: by.id, role: by.role, purchaseId: p.id });
  return p;
}

/** Carries out a decided dispute (C-EDU-075): a refund for the buyer, or payment to the seller. */
export async function finishDecision(tx: Tx, p: Purchase, by: By, note?: string) {
  if (p.state === "DISPUTE_RESOLVED_SELLER") return settle(tx, p, by, note);
  if (p.state !== "DISPUTE_RESOLVED_BUYER") throw new UserError("This order has no decision waiting to be carried out.");
  p = await move(tx, p, "REFUND_INITIATED", by, note);
  await refund(tx, p, by);
  return move(tx, p, "REFUNDED", by);
}

export async function lockPurchase(tx: Tx, id: string) {
  const [p] = await tx.select().from(s.purchases).where(eq(s.purchases.id, id)).for("update");
  if (!p) throw new UserError("Purchase not found");
  return p;
}

/**
 * Time-based steps, run when someone opens the marketplace (there is no scheduler yet):
 * handed-over items confirm themselves after 48 hours, and a dispute the seller ignores for 48 hours goes to the buyer.
 */
export async function sweepMarket(schoolId: string, now = new Date()) {
  const system: By = { id: null, role: "system" };
  const confirmBefore = new Date(now.getTime() - AUTO_CONFIRM_HOURS * 3600_000);
  const answerBefore = new Date(now.getTime() - SELLER_RESPONSE_HOURS * 3600_000);
  const due = await db.select({ id: s.purchases.id }).from(s.purchases).where(and(or(eq(s.purchases.schoolId, schoolId), eq(s.purchases.buyerSchoolId, schoolId)), or(
    and(eq(s.purchases.state, "CAPTURED"), isNotNull(s.purchases.handedOverAt), lt(s.purchases.handedOverAt, confirmBefore)),
    and(eq(s.purchases.state, "DISPUTED"), isNull(s.purchases.respondedAt), lt(s.purchases.disputedAt, answerBefore)),
    and(inArray(s.purchases.state, ["DISPUTE_RESOLVED_BUYER", "DISPUTE_RESOLVED_SELLER"]), isNotNull(s.purchases.decidedAt)),
  )));
  for (const { id } of due) {
    await db.transaction(async (tx) => {
      let p = await lockPurchase(tx, id);
      if (p.state === "CAPTURED") {
        p = await move(tx, p, "DELIVERY_CONFIRMED", system, `No dispute within ${AUTO_CONFIRM_HOURS} hours of hand-over`);
        await settle(tx, p, system);
      } else if (p.state === "DISPUTED" && !p.respondedAt) {
        p = await move(tx, p, "DISPUTE_RESOLVED_BUYER", system, `Seller didn't answer within ${SELLER_RESPONSE_HOURS} hours`);
        await tx.update(s.purchases).set({ resolution: "Buyer wins: the seller didn't answer in time." }).where(eq(s.purchases.id, p.id));
        p = await move(tx, p, "REFUND_INITIATED", system);
        await refund(tx, p, system);
        await move(tx, p, "REFUNDED", system);
      } else {
        const step = sweepStep(p, now);
        if (step === "finish") await finishDecision(tx, p, system, `No appeal within ${APPEAL_HOURS} hours`);
        else if (step === "finish_lapsed") {
          await tx.update(s.purchases).set({ appealOutcome: "lapsed" }).where(eq(s.purchases.id, p.id));
          await finishDecision(tx, p, system, `Appeal not decided within ${APPEAL_DECIDE_DAYS} days, so the first decision stands`);
        }
      }
    });
  }
  return due.length;
}

export async function returnStock(tx: Tx, listingId: string) {
  const l = await tx.query.listings.findFirst({ where: eq(s.listings.id, listingId) });
  if (!l) return;
  await tx.update(s.listings).set({ quantity: l.quantity + 1, status: l.status === "sold_out" ? "live" : l.status }).where(eq(s.listings.id, listingId));
}

export const OPEN_STATES: PurchaseState[] = ["PENDING", "AUTHORISED", "CAPTURED", "DISPUTED"];
export const openFilter = inArray(s.purchases.state, OPEN_STATES);
