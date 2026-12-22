import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { audit } from "./audit";
import { UserError } from "./errors";
import { refreshInvoiceStatus } from "./fees";
import { refundable, refundDecisionProblem, statusAfterRefund } from "./refund-rules";
import { notifyMany, schoolPeople } from "./notify-events";

type Ctx = { user: { id: string; name: string }; school: { id: string } };
type Method = (typeof s.paymentMethod.enumValues)[number];

/** Someone with fees.manage asks to pay money back from a cleared payment (C-EDU-042). Nothing moves until a second person approves and it is paid. */
export async function requestRefund(ctx: Ctx, v: { paymentId: string; amount: number; reason: string; payoutMethod: Method }) {
  return db.transaction(async (tx) => {
    const [p] = await tx.select().from(s.payments).where(and(eq(s.payments.id, v.paymentId), eq(s.payments.schoolId, ctx.school.id))).for("update");
    if (!p) throw new UserError("That payment wasn't found.");
    if (p.status !== "cleared") throw new UserError("Only a cleared payment can be refunded.");
    const earlier = await tx.select({ amount: s.refunds.amount, status: s.refunds.status }).from(s.refunds).where(eq(s.refunds.paymentId, p.id));
    const left = refundable(p.amount, earlier);
    if (v.amount > left) throw new UserError(`At most ${left.toLocaleString("en-UG")} can still be refunded from this payment.`);
    const [r] = await tx.insert(s.refunds).values({ schoolId: ctx.school.id, paymentId: p.id, amount: v.amount, reason: v.reason, payoutMethod: v.payoutMethod, requestedBy: ctx.user.id }).returning();
    await audit(ctx, "fees.refund.request", "refund", r.id, { payment: p.id, receiptNo: p.receiptNo, amount: v.amount, reason: v.reason }, tx);
    return r;
  }).then(async (r) => {
    await notifyMany(await schoolPeople(ctx.school.id, ["institution_admin"]), { kind: "approval", title: "A refund needs a second person's approval", body: `${ctx.user.name} asked to refund ${r.amount.toLocaleString("en-UG")}.`, href: "/fees/refunds" }, { except: ctx.user.id, skipIfUnreadSameHref: true });
    return r;
  });
}

/** A second person approves or turns down a refund. */
export async function decideRefund(ctx: Ctx, v: { id: string; decision: "approved" | "rejected"; reason?: string | null }) {
  const r = await db.query.refunds.findFirst({ where: and(eq(s.refunds.id, v.id), eq(s.refunds.schoolId, ctx.school.id)) });
  if (!r) throw new UserError("That refund wasn't found.");
  const problem = refundDecisionProblem(r, ctx.user.id);
  if (problem) throw new UserError(problem);
  if (v.decision === "rejected" && !v.reason) throw new UserError("Say why the refund is turned down.");
  const [done] = await db.update(s.refunds).set({ status: v.decision, decidedBy: ctx.user.id, decidedAt: new Date(), rejectReason: v.decision === "rejected" ? v.reason ?? null : null })
    .where(and(eq(s.refunds.id, r.id), eq(s.refunds.status, "requested"))).returning();
  if (!done) throw new UserError("Someone has already answered this refund.");
  await audit(ctx, `fees.refund.${v.decision === "approved" ? "approve" : "reject"}`, "refund", r.id, { amount: r.amount, reason: v.reason ?? null });
  await notifyMany([r.requestedBy], { kind: "school", title: v.decision === "approved" ? "Refund approved: it can be paid now" : "Refund turned down", body: v.decision === "approved" ? `${r.amount.toLocaleString("en-UG")} can now be paid back.` : `Reason: ${v.reason}`, href: "/fees/refunds" });
  return done;
}

/**
 * Records that an approved refund was paid to the payer (EDUCOM doesn't send it: payouts through mobile money stay off until
 * the provider accounts are set up). If the payment is still in escrow, the money comes out of escrow and the school is owed
 * less; if it was already paid to the school, the school paid it back from its own account and the ledger is not touched.
 */
export async function markRefundPaid(ctx: Ctx, v: { id: string; payoutRef?: string | null }) {
  return db.transaction(async (tx) => {
    const [r] = await tx.select().from(s.refunds).where(and(eq(s.refunds.id, v.id), eq(s.refunds.schoolId, ctx.school.id))).for("update");
    if (!r) throw new UserError("That refund wasn't found.");
    if (r.status !== "approved") throw new UserError(r.status === "paid" ? "This refund is already marked paid." : "A refund must be approved before it is paid.");
    const [p] = await tx.select().from(s.payments).where(eq(s.payments.id, r.paymentId)).for("update");
    if (!p || p.status !== "cleared") throw new UserError("The payment is no longer cleared.");
    if (p.refunded + r.amount > p.amount) throw new UserError("That would refund more than was paid.");
    const [settled] = await tx.select({ n: sql<number>`count(*)::int` }).from(s.ledgerEntries).where(and(eq(s.ledgerEntries.paymentId, p.id), isNotNull(s.ledgerEntries.settlementId)));
    const fromEscrow = settled.n === 0;
    if (fromEscrow) {
      const txnId = randomUUID();
      await tx.insert(s.ledgerEntries).values([
        { txnId, schoolId: p.schoolId, account: "escrow", amount: -r.amount, paymentId: p.id, memo: `Refund on ${p.receiptNo}` },
        { txnId, schoolId: p.schoolId, account: "school_payable", amount: r.amount, paymentId: p.id, memo: `Refund on ${p.receiptNo}: school owed less` },
      ]);
    }
    const refunded = p.refunded + r.amount;
    await tx.update(s.payments).set({ refunded, status: statusAfterRefund(p.amount, refunded) }).where(eq(s.payments.id, p.id));
    const [done] = await tx.update(s.refunds).set({ status: "paid", paidBy: ctx.user.id, paidAt: new Date(), payoutRef: v.payoutRef ?? null, fromEscrow }).where(eq(s.refunds.id, r.id)).returning();
    await refreshInvoiceStatus(tx, p.invoiceId);
    await audit(ctx, "fees.refund.paid", "refund", r.id, { amount: r.amount, payment: p.id, fromEscrow, payoutRef: v.payoutRef ?? null }, tx);
    return done;
  });
}
