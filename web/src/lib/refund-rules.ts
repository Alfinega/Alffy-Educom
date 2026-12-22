/* Refunds (C-EDU-042): pure rules, tested without a database. */

type R = { amount: number; status: "requested" | "approved" | "paid" | "rejected" };

/** What can still be refunded from a payment: its amount less every refund that wasn't turned down. */
export const refundable = (paymentAmount: number, refunds: R[]) => Math.max(0, paymentAmount - refunds.filter((r) => r.status !== "rejected").reduce((a, r) => a + r.amount, 0));

/** The person who asked for a refund can't approve it: a second person must (two-person rule). */
export const refundDecisionProblem = (refund: { requestedBy: string | null; status: string }, userId: string) =>
  refund.status !== "requested" ? "Someone has already answered this refund." : refund.requestedBy === userId ? "Someone other than the person who asked must approve a refund." : null;

/** A payment's status once its refunds are paid. */
export const statusAfterRefund = (amount: number, refunded: number) => (refunded >= amount ? "refunded" as const : "cleared" as const);

/** What a payment still counts for towards an invoice and a settlement. */
export const netOfRefunds = (p: { amount: number; refunded: number }) => Math.max(0, p.amount - p.refunded);
