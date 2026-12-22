import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema as s, type Tx } from "@/db";
import { audit } from "./audit";
import { recordPlatformPayment, vatOf } from "./billing";
import { UserError } from "./errors";
import { airtelConfigured, mtnConfigured, providerFor } from "./providers";
import { apiOrderProblem, apiPlanPeriod, apiPlans, currentApiPlan, payReference, smsOrderProblem, smsOrderTotal, smsPrice, type ApiPlanCode, type ApiPlans, type SmsPrice } from "./platform-pay-rules";
import { vatSplit } from "./billing-rules";

type Actor = { user: { id: string }; school: { id: string } | null; impersonation?: { id: string; by: { id: string } } | null } | null;
type Mobile = "mtn_momo" | "airtel_money";

/** Whether paying EDUCOM by this mobile money network works in the app: only with EDUCOM's own account connected. */
export const mobileConnected = (m: Mobile) => (m === "mtn_momo" ? mtnConfigured() : airtelConfigured());

export async function smsPriceOf(): Promise<SmsPrice> {
  const [row] = await db.select({ value: s.platformSettings.value }).from(s.platformSettings).where(eq(s.platformSettings.key, "sms"));
  return smsPrice(row?.value as Partial<SmsPrice> | undefined);
}

export async function apiPlansOf(): Promise<ApiPlans> {
  const [row] = await db.select({ value: s.platformSettings.value }).from(s.platformSettings).where(eq(s.platformSettings.key, "api_plans"));
  return apiPlans(row?.value as Parameters<typeof apiPlans>[0]);
}

const phoneOf = (raw: string) => raw.replace(/[\s-]/g, "").replace(/^0/, "+256").replace(/^256/, "+256");

/** Asks the network to prompt the payer's phone, and returns the provider's reference. */
async function prompt(method: Mobile, amount: number, phone: string, reference: string) {
  if (!mobileConnected(method)) throw new UserError("Paying EDUCOM by mobile money in the app starts once EDUCOM's mobile money account is connected. Choose bank for now.");
  return (await providerFor(method).requestToPay({ amount, currency: "UGX", phone: phoneOf(phone), reference })).providerRef;
}

/** A school orders SMS credits. Mobile money (when connected) prompts the phone; bank waits for EDUCOM to confirm the money arrived. */
export async function orderSmsCredits(ctx: NonNullable<Actor> & { school: { id: string } }, v: { credits: number; method: Mobile | "bank"; phone: string | null }) {
  const price = await smsPriceOf();
  const problem = smsOrderProblem(v.credits, price);
  if (problem) throw new UserError(problem);
  const open = await db.select({ id: s.platformPayments.id }).from(s.platformPayments)
    .where(and(eq(s.platformPayments.schoolId, ctx.school.id), eq(s.platformPayments.kind, "sms_credits"), eq(s.platformPayments.status, "pending")));
  if (open.length >= 3) throw new UserError("The school already has 3 SMS orders waiting. Cancel one or wait for EDUCOM to confirm them.");
  const t = smsOrderTotal(v.credits, price, await vatOf());
  const reference = payReference("sms_credits");
  const providerRef = v.method === "bank" ? null : await prompt(v.method, t.total, v.phone ?? "", reference);
  const [p] = await db.insert(s.platformPayments).values({ schoolId: ctx.school.id, kind: "sms_credits", credits: v.credits, amount: t.total, vatAmount: t.vat,
    reference, method: v.method, payerPhone: v.method === "bank" ? null : phoneOf(v.phone ?? ""), providerRef, requestedBy: ctx.user.id }).returning();
  await audit(ctx, "billing.sms.order", "platform_payment", p.id, { credits: v.credits, amount: t.total, method: v.method, reference });
  return p;
}

/** A school pays one of EDUCOM's invoices by mobile money in the app (only when EDUCOM's account for that network is connected). */
export async function payInvoiceInApp(ctx: NonNullable<Actor> & { school: { id: string } }, v: { invoiceId: string; method: Mobile; phone: string }) {
  const inv = await db.query.platformInvoices.findFirst({ where: and(eq(s.platformInvoices.id, v.invoiceId), eq(s.platformInvoices.schoolId, ctx.school.id)) });
  if (!inv || inv.status !== "unpaid") throw new UserError("That invoice is already paid or void.");
  const waiting = await db.query.platformPayments.findFirst({ where: and(eq(s.platformPayments.invoiceId, inv.id), eq(s.platformPayments.status, "pending")) });
  if (waiting) throw new UserError("A payment for this invoice is already waiting for the network to confirm it.");
  const reference = payReference("invoice");
  const providerRef = await prompt(v.method, inv.amount, v.phone, reference);
  const [p] = await db.insert(s.platformPayments).values({ schoolId: ctx.school.id, kind: "invoice", invoiceId: inv.id, amount: inv.amount, vatAmount: inv.vatAmount,
    reference, method: v.method, payerPhone: phoneOf(v.phone), providerRef, requestedBy: ctx.user.id }).returning();
  await audit(ctx, "billing.invoice.pay_request", "platform_payment", p.id, { invoice: inv.number, amount: inv.amount, method: v.method });
  return { payment: p, invoice: inv };
}

/** A school orders a month of a paid API plan (C-EDU-079). Mobile money (when connected) prompts the phone; bank waits for EDUCOM. */
export async function orderApiPlan(ctx: NonNullable<Actor> & { school: { id: string } }, v: { plan: string; method: Mobile | "bank"; phone: string | null }) {
  const plans = await apiPlansOf();
  const problem = apiOrderProblem(v.plan, plans);
  if (problem) throw new UserError(problem);
  const open = await db.select({ id: s.platformPayments.id }).from(s.platformPayments)
    .where(and(eq(s.platformPayments.schoolId, ctx.school.id), eq(s.platformPayments.kind, "api_plan"), eq(s.platformPayments.status, "pending")));
  if (open.length) throw new UserError("The school already has an API plan order waiting. Cancel it or wait for EDUCOM to confirm it.");
  const t = vatSplit(plans[v.plan as ApiPlanCode].price, await vatOf());
  const reference = payReference("api_plan");
  const providerRef = v.method === "bank" ? null : await prompt(v.method, t.total, v.phone ?? "", reference);
  const [p] = await db.insert(s.platformPayments).values({ schoolId: ctx.school.id, kind: "api_plan", apiPlan: v.plan, amount: t.total, vatAmount: t.vat,
    reference, method: v.method, payerPhone: v.method === "bank" ? null : phoneOf(v.phone ?? ""), providerRef, requestedBy: ctx.user.id }).returning();
  await audit(ctx, "billing.api_plan.order", "platform_payment", p.id, { plan: v.plan, amount: t.total, method: v.method, reference });
  return p;
}

async function extendApiPlan(tx: Tx, schoolId: string, plan: ApiPlanCode) {
  const [sc] = await tx.select({ settings: s.schools.settings }).from(s.schools).where(eq(s.schools.id, schoolId)).for("update");
  const until = apiPlanPeriod(currentApiPlan(sc.settings.api), plan);
  await tx.update(s.schools).set({ settings: { ...sc.settings, api: { plan, until: until.toISOString() } } }).where(eq(s.schools.id, schoolId));
  return until;
}

async function addCredits(tx: Tx, schoolId: string, n: number) {
  await tx.update(s.schools).set({ settings: sql`jsonb_set(${s.schools.settings}, '{smsCredits}', to_jsonb(coalesce((${s.schools.settings}->>'smsCredits')::int, 0) + ${n}))` }).where(eq(s.schools.id, schoolId));
}

/** Marks a waiting payment paid: the invoice is paid, or the credits are added. Only a waiting payment moves, so it runs once. */
export async function markPlatformPaid(actor: Actor, id: string, ref: string | null) {
  return db.transaction(async (tx) => {
    const [p] = await tx.update(s.platformPayments).set({ status: "paid", decidedBy: actor?.user.id ?? null, decidedAt: new Date(), note: ref })
      .where(and(eq(s.platformPayments.id, id), eq(s.platformPayments.status, "pending"))).returning();
    if (!p) throw new UserError("That payment was already decided.");
    if (p.kind === "invoice" && p.invoiceId) {
      const inv = await tx.query.platformInvoices.findFirst({ where: eq(s.platformInvoices.id, p.invoiceId) });
      if (inv?.status === "unpaid") await recordPlatformPayment(actor, inv.id, { method: p.method, ref: p.providerRef ?? ref ?? p.reference }, tx);
    }
    if (p.kind === "sms_credits" && p.credits) await addCredits(tx, p.schoolId, p.credits);
    if (p.kind === "api_plan" && (p.apiPlan === "developer" || p.apiPlan === "business")) await extendApiPlan(tx, p.schoolId, p.apiPlan);
    await audit(actor && { ...actor, school: { id: p.schoolId } }, "billing.platform_payment.paid", "platform_payment", p.id, { kind: p.kind, amount: p.amount, credits: p.credits, reference: p.reference }, tx);
    return p;
  });
}

export async function markPlatformFailed(actor: Actor, id: string, status: "failed" | "cancelled", note: string | null) {
  const [p] = await db.update(s.platformPayments).set({ status, decidedBy: actor?.user.id ?? null, decidedAt: new Date(), note })
    .where(and(eq(s.platformPayments.id, id), eq(s.platformPayments.status, "pending"))).returning();
  if (!p) throw new UserError("That payment was already decided.");
  await audit(actor && { ...actor, school: { id: p.schoolId } }, `billing.platform_payment.${status}`, "platform_payment", p.id, { reference: p.reference, note });
  return p;
}

/** A provider's final answer for a payment to EDUCOM. Returns null when the reference isn't one of these. */
export async function applyPlatformResult(providerRef: string, status: "SUCCESSFUL" | "FAILED", amount: number | null) {
  const p = await db.query.platformPayments.findFirst({ where: eq(s.platformPayments.providerRef, providerRef) });
  if (!p) return null;
  if (p.status !== "pending") return status === "SUCCESSFUL" ? "cleared" as const : "failed" as const;
  if (status === "SUCCESSFUL") {
    if (amount !== null && amount !== p.amount) return "amount_mismatch" as const;
    await markPlatformPaid(null, p.id, null);
    return "cleared" as const;
  }
  await markPlatformFailed(null, p.id, "failed", "The network reported it failed.");
  return "failed" as const;
}

/** EDUCOM staff give a school SMS credits without payment (for example a pilot or a correction). Always audited with a reason. */
export async function grantSmsCredits(actor: NonNullable<Actor>, schoolId: string, credits: number, reason: string) {
  await db.transaction(async (tx) => {
    await addCredits(tx, schoolId, credits);
    await audit({ ...actor, school: { id: schoolId } }, "billing.sms.grant", "school", schoolId, { credits, reason }, tx);
  });
}

export async function pendingPlatformPayments() {
  return db.select({ p: s.platformPayments, school: s.schools.name, invoice: s.platformInvoices.number }).from(s.platformPayments)
    .innerJoin(s.schools, eq(s.schools.id, s.platformPayments.schoolId)).leftJoin(s.platformInvoices, eq(s.platformInvoices.id, s.platformPayments.invoiceId))
    .where(inArray(s.platformPayments.status, ["pending"])).orderBy(s.platformPayments.createdAt);
}

/** How schools pay EDUCOM by bank, as EDUCOM staff wrote it (platform_settings "pay_to"). Empty = not entered yet. */
export async function payToOf(): Promise<string> {
  const [row] = await db.select({ value: s.platformSettings.value }).from(s.platformSettings).where(eq(s.platformSettings.key, "pay_to"));
  const v = row?.value as { text?: unknown } | undefined;
  return typeof v?.text === "string" ? v.text : "";
}
