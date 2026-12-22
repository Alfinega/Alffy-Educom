import "server-only";
import { and, asc, count, countDistinct, eq, inArray, sql } from "drizzle-orm";
import { db, schema as s, type Tx } from "@/db";
import { audit } from "./audit";
import { UserError } from "./errors";
import { todayUG } from "./queries";
import { addDays, firstPeriod, limitProblem, modulesLeftOut, nextPeriod, periodPrice, platformInvoiceNo, statusOn, vatSettings, vatSplit, type Cycle, type SubStatus, type VatSettings } from "./billing-rules";
import { FEATURES } from "./rbac";

type Actor = { user: { id: string }; school: { id: string } | null; impersonation?: { id: string; by: { id: string } } | null } | null;
type Q = typeof db | Tx;

export const PAYMENT_TERMS_DAYS = 14;

export async function plans(q: Q = db) {
  return q.select().from(s.subscriptionPlans).orderBy(asc(s.subscriptionPlans.sortOrder));
}

export async function subscriptionOf(schoolId: string, q: Q = db) {
  const row = await q.select({ sub: s.schoolSubscriptions, plan: s.subscriptionPlans }).from(s.schoolSubscriptions)
    .innerJoin(s.subscriptionPlans, eq(s.subscriptionPlans.id, s.schoolSubscriptions.planId))
    .where(eq(s.schoolSubscriptions.schoolId, schoolId)).then((r) => r[0]);
  return row ?? null;
}

export async function usage(schoolId: string, q: Q = db) {
  const [[st], [sf]] = await Promise.all([
    q.select({ n: count() }).from(s.students).where(and(eq(s.students.schoolId, schoolId), inArray(s.students.status, ["active", "draft", "consent_given", "pending"]))),
    q.select({ n: countDistinct(s.memberships.userId) }).from(s.memberships).where(and(eq(s.memberships.schoolId, schoolId), inArray(s.memberships.role, ["institution_admin", "hod", "staff"]))),
  ]);
  return { students: Number(st.n), staff: Number(sf.n) };
}

/** Refuses adding people beyond the school's plan. Schools without a subscription row (none after migration 0017) are not limited. */
export async function assertWithinPlan(schoolId: string, kind: "students" | "staff", adding: number, q: Q = db) {
  const cur = await subscriptionOf(schoolId, q);
  if (!cur || adding <= 0) return;
  const u = await usage(schoolId, q);
  const problem = limitProblem(kind, u[kind], adding, cur.plan, cur.plan.name);
  if (problem) throw new UserError(problem);
}

/** A new school starts on the Trial plan for the plan's trial days. */
export async function startTrial(actor: Actor, schoolId: string, tx: Tx) {
  const [trial] = await tx.select().from(s.subscriptionPlans).where(eq(s.subscriptionPlans.code, "trial"));
  if (!trial) throw new UserError("The Trial plan is missing. Run the database update first.");
  const today = todayUG();
  const [sub] = await tx.insert(s.schoolSubscriptions).values({ schoolId, planId: trial.id, status: "trialing", trialEndsOn: addDays(today, (trial.trialDays ?? 30) - 1) }).returning();
  await audit(actor && { ...actor, school: { id: schoolId } }, "billing.trial.start", "school_subscription", sub.id, { endsOn: sub.trialEndsOn }, tx);
  return sub;
}

/** EDUCOM's VAT settings (platform_settings "billing"); none saved = no VAT. */
export async function vatOf(q: Q = db): Promise<VatSettings> {
  const [row] = await q.select({ value: s.platformSettings.value }).from(s.platformSettings).where(eq(s.platformSettings.key, "billing"));
  return vatSettings(row?.value as Partial<VatSettings> | undefined);
}

/** Modules the school's plan leaves out (C-EDU-032). No subscription, or a plan with no module list, leaves nothing out. */
export async function planModulesOff(schoolId: string, q: Q = db): Promise<string[]> {
  const cur = await subscriptionOf(schoolId, q);
  return cur ? modulesLeftOut(cur.plan.features ?? [], Object.keys(FEATURES)) : [];
}

const priceOf = (sub: { customPriceUgx: number | null; cycle: string }, plan: { priceMonthlyUgx: number | null }) =>
  sub.customPriceUgx ?? periodPrice(plan.priceMonthlyUgx, sub.cycle as Cycle);

async function nextInvoiceNo(tx: Tx, year: number) {
  const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(s.platformInvoices).where(sql`${s.platformInvoices.number} like ${`EDU-${year}-%`}`);
  return platformInvoiceNo(year, n + 1);
}

/** Issues the invoice for a period (idempotent per period). Free and unpriced periods get no invoice. */
async function invoicePeriod(actor: Actor, tx: Tx, sub: typeof s.schoolSubscriptions.$inferSelect, plan: typeof s.subscriptionPlans.$inferSelect, period: { start: string; end: string }, today = todayUG()) {
  const price = priceOf(sub, plan);
  if (price === null || price <= 0) return null;
  const vat = await vatOf(tx);
  const split = vatSplit(price, vat);
  const [inv] = await tx.insert(s.platformInvoices).values({
    schoolId: sub.schoolId, subscriptionId: sub.id, number: await nextInvoiceNo(tx, Number(today.slice(0, 4))), planName: plan.name,
    periodStart: period.start, periodEnd: period.end, amount: split.total, subtotal: split.subtotal, vatRate: String(vat.rate), vatAmount: split.vat,
    dueOn: addDays(today > period.start ? today : period.start, PAYMENT_TERMS_DAYS),
  }).onConflictDoNothing().returning();
  if (inv) await audit(actor && { ...actor, school: { id: sub.schoolId } }, "billing.invoice.issue", "platform_invoice", inv.id, { number: inv.number, amount: split.total, subtotal: split.subtotal, vat: split.vat, vatRate: vat.rate }, tx);
  return inv ?? null;
}

/**
 * EDUCOM moves a school to a plan. A paid plan starts a billing period today and issues its first invoice; the Trial plan
 * restarts the trial. customPriceUgx is required for Enterprise and optional (an agreed price) for the others.
 */
export async function changePlan(actor: Actor, schoolId: string, v: { planCode: string; cycle: Cycle; customPriceUgx: number | null; note?: string | null }) {
  return db.transaction(async (tx) => {
    const [plan] = await tx.select().from(s.subscriptionPlans).where(and(eq(s.subscriptionPlans.code, v.planCode), eq(s.subscriptionPlans.isActive, true)));
    if (!plan) throw new UserError("Pick an active plan.");
    if (plan.code === "enterprise" && !v.customPriceUgx) throw new UserError("Enterprise is priced per school: enter the agreed price.");
    if (plan.code !== "trial" && plan.code !== "enterprise" && plan.priceMonthlyUgx === null && !v.customPriceUgx) throw new UserError(`${plan.name} has no UGX price yet. Set it in the plans table first.`);
    const u = await usage(schoolId, tx);
    for (const kind of ["students", "staff"] as const) {
      const p = limitProblem(kind, u[kind], 0, plan, plan.name);
      if (p) throw new UserError(`The school already has ${u[kind]} ${kind}, more than ${plan.name} allows.`);
    }
    const today = todayUG();
    const isTrial = plan.code === "trial";
    const period = isTrial ? null : firstPeriod(today, v.cycle);
    const values = {
      planId: plan.id, cycle: v.cycle, customPriceUgx: isTrial ? null : v.customPriceUgx, note: v.note ?? null, updatedAt: new Date(),
      status: (isTrial ? "trialing" : "active") as SubStatus,
      trialEndsOn: isTrial ? addDays(today, (plan.trialDays ?? 30) - 1) : null,
      currentPeriodStart: period?.start ?? null, currentPeriodEnd: period?.end ?? null,
    };
    const existing = await tx.query.schoolSubscriptions.findFirst({ where: eq(s.schoolSubscriptions.schoolId, schoolId) });
    const [sub] = existing
      ? await tx.update(s.schoolSubscriptions).set(values).where(eq(s.schoolSubscriptions.id, existing.id)).returning()
      : await tx.insert(s.schoolSubscriptions).values({ schoolId, ...values }).returning();
    // Unpaid invoices for the old plan are voided so the school is never asked to pay for two plans at once.
    await tx.update(s.platformInvoices).set({ status: "void" }).where(and(eq(s.platformInvoices.subscriptionId, sub.id), eq(s.platformInvoices.status, "unpaid")));
    const inv = period ? await invoicePeriod(actor, tx, sub, plan, period) : null;
    await audit(actor && { ...actor, school: { id: schoolId } }, "billing.plan.change", "school_subscription", sub.id, { from: existing?.planId ?? null, to: plan.code, cycle: v.cycle, customPriceUgx: v.customPriceUgx }, tx);
    return { sub, plan, invoice: inv };
  });
}

/** Records a payment EDUCOM received for one of its invoices (bank, mobile money or cash). No money moves in EDUCOM itself. */
export async function recordPlatformPayment(actor: Actor, invoiceId: string, v: { method: string; ref: string | null }, inTx?: Tx) {
  const run = <T,>(f: (tx: Tx) => Promise<T>) => (inTx ? f(inTx) : db.transaction(f));
  return run(async (tx) => {
    const [inv] = await tx.update(s.platformInvoices).set({ status: "paid", paidAt: new Date(), paymentMethod: v.method, paymentRef: v.ref, recordedBy: actor?.user.id ?? null })
      .where(and(eq(s.platformInvoices.id, invoiceId), eq(s.platformInvoices.status, "unpaid"))).returning();
    if (!inv) throw new UserError("That invoice is already paid or void.");
    const [{ n }] = await tx.select({ n: count() }).from(s.platformInvoices).where(and(eq(s.platformInvoices.subscriptionId, inv.subscriptionId), eq(s.platformInvoices.status, "unpaid")));
    if (Number(n) === 0) await tx.update(s.schoolSubscriptions).set({ status: "active", updatedAt: new Date() }).where(and(eq(s.schoolSubscriptions.id, inv.subscriptionId), inArray(s.schoolSubscriptions.status, ["past_due", "suspended", "active"])));
    await audit(actor && { ...actor, school: { id: inv.schoolId } }, "billing.invoice.paid", "platform_invoice", inv.id, { number: inv.number, amount: inv.amount, method: v.method }, tx);
    return inv;
  });
}

/**
 * The daily billing run (called by the scheduler, or by hand from the console): rolls paid periods forward and invoices
 * them a week ahead (auto-invoicing), and moves overdue schools to past due and then suspended (dunning).
 */
export async function billingTick(actor: Actor, today = todayUG()) {
  const rows = await db.select({ sub: s.schoolSubscriptions, plan: s.subscriptionPlans }).from(s.schoolSubscriptions)
    .innerJoin(s.subscriptionPlans, eq(s.subscriptionPlans.id, s.schoolSubscriptions.planId));
  const out = { invoiced: 0, changed: [] as { schoolId: string; from: SubStatus; to: SubStatus }[] };
  for (const { sub, plan } of rows) {
    await db.transaction(async (tx) => {
      let cur = sub;
      if ((cur.status === "active" || cur.status === "past_due") && cur.currentPeriodEnd && addDays(today, 7) > cur.currentPeriodEnd) {
        const next = nextPeriod(cur.currentPeriodEnd, cur.cycle as Cycle);
        const inv = await invoicePeriod(actor, tx, cur, plan, next, today);
        if (inv) out.invoiced++;
        if (today > cur.currentPeriodEnd) {
          [cur] = await tx.update(s.schoolSubscriptions).set({ currentPeriodStart: next.start, currentPeriodEnd: next.end, updatedAt: new Date() }).where(eq(s.schoolSubscriptions.id, cur.id)).returning();
        }
      }
      const [oldest] = await tx.select({ due: s.platformInvoices.dueOn }).from(s.platformInvoices)
        .where(and(eq(s.platformInvoices.subscriptionId, cur.id), eq(s.platformInvoices.status, "unpaid"))).orderBy(asc(s.platformInvoices.dueOn)).limit(1);
      const to = statusOn(today, { status: cur.status, trialEndsOn: cur.trialEndsOn, onTrialPlan: plan.code === "trial" }, oldest?.due ?? null);
      if (to !== cur.status) {
        await tx.update(s.schoolSubscriptions).set({ status: to, updatedAt: new Date() }).where(eq(s.schoolSubscriptions.id, cur.id));
        await audit(actor && { ...actor, school: { id: cur.schoolId } }, "billing.status", "school_subscription", cur.id, { from: cur.status, to }, tx);
        out.changed.push({ schoolId: cur.schoolId, from: cur.status, to });
      }
    });
  }
  return out;
}

/** Read-only message for a suspended school, or null. */
export async function billingReadOnly(schoolId: string): Promise<string | null> {
  const [row] = await db.select({ status: s.schoolSubscriptions.status }).from(s.schoolSubscriptions).where(eq(s.schoolSubscriptions.schoolId, schoolId));
  return row?.status === "suspended" ? "This school's EDUCOM subscription is suspended for an unpaid invoice, so EDUCOM is read-only. The school admin can see the invoice under Billing." : null;
}
