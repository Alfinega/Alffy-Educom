import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql, isNotNull } from "drizzle-orm";
import { db, schema as s, type Tx } from "@/db";
import { audit } from "./audit";
import { addWorkingDays, isoDate } from "./money";

import { UserError } from "./errors";
import { feeItemApplies } from "./campus-rules";
import { onPaymentCleared, onPaymentFailed } from "./notify-events";
import { netOfRefunds } from "./refund-rules";
import { monthlyParts } from "./billing-cycles";
type Ctx = { user: { id: string }; school: { id: string } };

/**
 * Creates one invoice per actively enrolled student for the term, from the term's fee items
 * (matched on level and day/boarding). Scholarship percentage becomes a discount. Skips students already invoiced.
 * Billing cycles (C-EDU-043): a learner whose family pays monthly gets the invoice split into monthly parts; one who pays
 * annually also gets the year's later terms invoiced now, due the same day, for every later term that has fee items.
 */
export async function generateInvoices(ctx: Ctx, termId: string, dueOn: string) {
  return db.transaction(async (tx) => {
    const term = await tx.query.terms.findFirst({ where: and(eq(s.terms.id, termId), eq(s.terms.schoolId, ctx.school.id)) });
    if (!term) throw new UserError("Term not found");
    const items = await tx.select().from(s.feeItems).where(eq(s.feeItems.termId, termId));
    if (!items.length) throw new UserError("Add fee items for this term first");

    const enrolled = await tx
      .select({ student: s.students, levelId: s.streams.levelId, campusId: s.streams.campusId })
      .from(s.enrolments)
      .innerJoin(s.students, eq(s.students.id, s.enrolments.studentId))
      .innerJoin(s.streams, eq(s.streams.id, s.enrolments.streamId))
      .where(and(eq(s.enrolments.yearId, term.yearId), eq(s.enrolments.status, "active"), eq(s.students.status, "active"), eq(s.enrolments.schoolId, ctx.school.id)));
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(s.invoices).where(eq(s.invoices.schoolId, ctx.school.id));
    let seq = n;
    // Transport fees are billed from the student's route (decision 4: transport fees linked to billing).
    const rides = new Map((await tx.select({ studentId: s.routeAssignments.studentId, name: s.routes.name, fee: s.routes.termFee }).from(s.routeAssignments)
      .innerJoin(s.routes, eq(s.routes.id, s.routeAssignments.routeId)).where(eq(s.routes.schoolId, ctx.school.id))).map((r) => [r.studentId, r]));

    const bill = async (t: { id: string; endsOn: string }, termItems: typeof items, who: typeof enrolled) => {
      const already = new Set((await tx.select({ id: s.invoices.studentId }).from(s.invoices).where(eq(s.invoices.termId, t.id))).map((r) => r.id));
      let made = 0, parts = 0;
      for (const { student, levelId, campusId } of who) {
        if (already.has(student.id)) continue;
        const lines = termItems
          .filter((i) => (!i.levelId || i.levelId === levelId) && (!i.studentType || i.studentType === student.studentType) && feeItemApplies(i, campusId))
          .map((i) => ({ name: i.name, amount: i.amount }));
        const ride = rides.get(student.id);
        if (ride && ride.fee > 0) lines.push({ name: `Transport (${ride.name})`, amount: ride.fee });
        const amount = lines.reduce((a, l) => a + l.amount, 0);
        const discount = Math.round((amount * (student.logistics.scholarshipPct ?? 0)) / 100);
        seq += 1;
        const [inv] = await tx.insert(s.invoices).values({
          schoolId: ctx.school.id, studentId: student.id, termId: t.id, number: `INV-${String(seq).padStart(6, "0")}`,
          lines, amount, discount, dueOn, status: amount - discount <= 0 ? "paid" : "unpaid",
        }).returning();
        if (student.logistics.paymentFrequency === "monthly") {
          const split = monthlyParts(amount - discount, dueOn, t.endsOn);
          if (split.length) { await tx.insert(s.invoiceInstalments).values(split.map((p) => ({ invoiceId: inv.id, ...p }))); parts++; }
        }
        made++;
      }
      return { made, parts };
    };

    const main = await bill(term, items, enrolled);
    // Annual payers: the year's later terms too, where their fee items are already set.
    const annual = enrolled.filter((e) => e.student.logistics.paymentFrequency === "annually");
    let ahead = 0;
    const missing: string[] = [];
    if (annual.length) {
      const later = (await tx.select().from(s.terms).where(and(eq(s.terms.yearId, term.yearId), eq(s.terms.schoolId, ctx.school.id)))).filter((t) => t.startsOn > term.startsOn);
      for (const t of later) {
        const tItems = await tx.select().from(s.feeItems).where(eq(s.feeItems.termId, t.id));
        if (!tItems.length) { missing.push(t.name); continue; }
        ahead += (await bill(t, tItems, annual)).made;
      }
    }
    await audit(ctx, "fees.invoices.generate", "term", termId, { created: main.made, monthly: main.parts, annualAhead: ahead, annualMissingTerms: missing }, tx);
    return { created: main.made, monthly: main.parts, ahead, missing, annualLearners: annual.length };
  });
}

export async function recordPayment(
  ctx: Ctx,
  input: { invoiceId: string; amount: number; method: (typeof s.paymentMethod.enumValues)[number]; payerPhone?: string; providerRef?: string },
) {
  const invoice = await db.query.invoices.findFirst({ where: and(eq(s.invoices.id, input.invoiceId), eq(s.invoices.schoolId, ctx.school.id)) });
  if (!invoice) throw new UserError("Invoice not found");
  if (invoice.status === "void") throw new UserError("This invoice is void");
  const [p] = await db.insert(s.payments).values({
    schoolId: ctx.school.id, invoiceId: invoice.id, amount: input.amount, method: input.method,
    payerPhone: input.payerPhone, providerRef: input.providerRef ?? null, recordedBy: ctx.user.id,
  }).returning();
  await audit(ctx, "fees.payment.record", "payment", p.id, { amount: p.amount, method: p.method });
  // Cash and bank deposits are confirmed by the bursar on entry; mobile money waits for the provider callback.
  if (input.method === "cash" || input.method === "bank") await clearPayment(ctx, p.id);
  return p;
}

/** Marks a payment cleared, issues a receipt and posts escrow ← payer, school payable → school. Idempotent. */
export async function clearPayment(ctx: Ctx | null, paymentId: string) {
  let newlyCleared = false;
  const out = await db.transaction(async (tx) => {
    const p = await tx.query.payments.findFirst({ where: eq(s.payments.id, paymentId) });
    if (!p) throw new UserError("Payment not found");
    if (ctx && p.schoolId !== ctx.school.id) throw new UserError("Payment not found");
    if (p.status === "cleared") return p;
    if (p.status !== "pending") throw new UserError(`Payment is ${p.status}`);
    const school = await tx.query.schools.findFirst({ where: eq(s.schools.id, p.schoolId) });
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(s.payments)
      .where(and(eq(s.payments.schoolId, p.schoolId), isNotNull(s.payments.receiptNo)));
    const receiptNo = `${school!.settings.receiptPrefix}-${String(n + 1).padStart(6, "0")}`;
    const [updated] = await tx.update(s.payments).set({ status: "cleared", clearedAt: new Date(), receiptNo }).where(eq(s.payments.id, p.id)).returning();
    const txnId = randomUUID();
    await tx.insert(s.ledgerEntries).values([
      { txnId, schoolId: p.schoolId, account: "escrow", amount: p.amount, paymentId: p.id, memo: `Fee payment ${receiptNo}` },
      { txnId, schoolId: p.schoolId, account: "school_payable", amount: -p.amount, paymentId: p.id, memo: `Owed to school for ${receiptNo}` },
    ]);
    await refreshInvoiceStatus(tx, p.invoiceId);
    await audit(ctx ?? { user: { id: "" }, school: { id: p.schoolId } }, "fees.payment.clear", "payment", p.id, { receiptNo }, tx);
    newlyCleared = true;
    return updated;
  });
  if (newlyCleared) await onPaymentCleared(paymentId);
  return out;
}

export async function failPayment(ctx: Ctx | null, paymentId: string) {
  const p = await db.query.payments.findFirst({ where: eq(s.payments.id, paymentId) });
  if (!p || (ctx && p.schoolId !== ctx.school.id)) throw new UserError("Payment not found");
  if (p.status !== "pending") return p;
  await db.update(s.payments).set({ status: "failed" }).where(eq(s.payments.id, p.id));
  await audit(ctx ?? { user: { id: "" }, school: { id: p.schoolId } }, "fees.payment.fail", "payment", p.id);
  await onPaymentFailed(p.id);
}

export async function refreshInvoiceStatus(tx: Tx, invoiceId: string) {
  const inv = await tx.query.invoices.findFirst({ where: eq(s.invoices.id, invoiceId) });
  if (!inv || inv.status === "void") return;
  const [{ paid }] = await tx.select({ paid: sql<number>`coalesce(sum(${s.payments.amount} - ${s.payments.refunded}),0)::bigint` }).from(s.payments)
    .where(and(eq(s.payments.invoiceId, invoiceId), eq(s.payments.status, "cleared")));
  const due = inv.amount - inv.discount;
  const status = Number(paid) >= due ? "paid" : Number(paid) > 0 ? "partial" : "unpaid";
  await tx.update(s.invoices).set({ status }).where(eq(s.invoices.id, invoiceId));
}

/**
 * Decision 14 (proposed rule): fees are paid to the school the next working day after they clear.
 * Moves every eligible cleared payment from escrow to a settlement. Refund disputes are not modelled yet.
 */
export async function runSettlement(ctx: Ctx, now = new Date()) {
  return db.transaction(async (tx) => {
    const school = await tx.query.schools.findFirst({ where: eq(s.schools.id, ctx.school.id) });
    const settled = tx.select({ id: s.ledgerEntries.paymentId }).from(s.ledgerEntries)
      .where(and(eq(s.ledgerEntries.schoolId, ctx.school.id), isNotNull(s.ledgerEntries.settlementId), isNotNull(s.ledgerEntries.paymentId)));
    const settledIds = new Set((await settled).map((r) => r.id));
    const cleared = await tx.select().from(s.payments).where(and(eq(s.payments.schoolId, ctx.school.id), eq(s.payments.status, "cleared")));
    // A payment with a refund still being decided waits, so the refund can come out of escrow (C-EDU-042).
    const openRefunds = new Set((await tx.select({ id: s.refunds.paymentId }).from(s.refunds)
      .where(and(eq(s.refunds.schoolId, ctx.school.id), inArray(s.refunds.status, ["requested", "approved"])))).map((r) => r.id));
    const today = isoDate(now);
    const eligible = cleared.filter((p) => !settledIds.has(p.id) && !openRefunds.has(p.id) && netOfRefunds(p) > 0 && p.clearedAt && isoDate(addWorkingDays(p.clearedAt, school!.settings.settlementDelayDays)) <= today);
    if (!eligible.length) return null;
    const amount = eligible.reduce((a, p) => a + netOfRefunds(p), 0);
    const [st] = await tx.insert(s.settlements).values({ schoolId: ctx.school.id, amount, scheduledFor: today }).returning();
    for (const p of eligible) {
      const txnId = randomUUID();
      await tx.insert(s.ledgerEntries).values([
        { txnId, schoolId: ctx.school.id, account: "school_payable", amount: netOfRefunds(p), paymentId: p.id, settlementId: st.id, memo: `Settled ${p.receiptNo}` },
        { txnId, schoolId: ctx.school.id, account: "escrow", amount: -netOfRefunds(p), paymentId: p.id, settlementId: st.id, memo: `Paid out ${p.receiptNo}` },
      ]);
    }
    await audit(ctx, "fees.settlement.create", "settlement", st.id, { amount, payments: eligible.length }, tx);
    return st;
  });
}

/** Balances are always calculated from the ledger, never stored (decision 25). */
export async function ledgerBalances(schoolId: string) {
  const rows = await db.select({ account: s.ledgerEntries.account, total: sql<string>`sum(${s.ledgerEntries.amount})` })
    .from(s.ledgerEntries).where(eq(s.ledgerEntries.schoolId, schoolId)).groupBy(s.ledgerEntries.account);
  const get = (a: string) => Number(rows.find((r) => r.account === a)?.total ?? 0);
  return { escrow: get("escrow"), owedToSchool: 0 - get("school_payable") || 0 };
}

export async function paidByInvoice(invoiceIds: string[]) {
  if (!invoiceIds.length) return new Map<string, number>();
  const rows = await db.select({ id: s.payments.invoiceId, paid: sql<string>`sum(${s.payments.amount} - ${s.payments.refunded})` }).from(s.payments)
    .where(and(inArray(s.payments.invoiceId, invoiceIds), eq(s.payments.status, "cleared"))).groupBy(s.payments.invoiceId);
  return new Map(rows.map((r) => [r.id, Number(r.paid)]));
}


/** Monthly parts of the given invoices (C-EDU-043), oldest first. */
export async function partsByInvoice(invoiceIds: string[]) {
  if (!invoiceIds.length) return new Map<string, { seq: number; dueOn: string; amount: number }[]>();
  const rows = await db.select().from(s.invoiceInstalments).where(inArray(s.invoiceInstalments.invoiceId, invoiceIds)).orderBy(s.invoiceInstalments.invoiceId, s.invoiceInstalments.seq);
  const m = new Map<string, { seq: number; dueOn: string; amount: number }[]>();
  for (const r of rows) m.set(r.invoiceId, [...(m.get(r.invoiceId) ?? []), { seq: r.seq, dueOn: r.dueOn, amount: r.amount }]);
  return m;
}
