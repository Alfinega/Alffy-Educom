import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { and, count, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { BillingService, OrderService, PayrollService, WalletService } from "@educom/brain/api";
import { db, schema as s } from "@/db";
import { callOf, invalid, notFound, page, pageInfo, uuid } from "./auth";
import { runAction } from "./bridge";
import { balanceOf, ensureWallet } from "../wallet";
import { mayReadDigital } from "../market-tiers";
import { appealDecision, buy, decideAppeal, orderAction, resolveDispute } from "@/app/(app)/market/actions";
import { appealCloses } from "../market-appeal";
import { orderVisible } from "../market-cross";
import { confirmTopup, freezeWallet, requestTopup } from "@/app/(app)/wallet/actions";
import { advanceRun, createRun } from "@/app/(app)/payroll/actions";
import { buyApiPlan, buySmsCredits, cancelSmsOrder, payInvoice } from "@/app/(app)/billing/actions";
import { apiPlansOf } from "../platform-pay";
import { currentApiPlan, kampalaDay } from "../platform-pay-rules";
import { vatSplit } from "../billing-rules";
import { vatOf } from "../billing";

const ts = (d: Date | null | undefined) => (d ? timestampFromDate(d) : undefined);
const opt = <T>(v: T | null | undefined) => v ?? undefined;
const big = (v: string | number | null | undefined) => BigInt(Math.round(Number(v ?? 0)));
const bigOpt = (v: string | number | null | undefined) => (v == null ? undefined : big(v));
type HC = Parameters<typeof callOf>[0];
type Perm = Parameters<ReturnType<typeof callOf>["ctx"]["perms"]["has"]>[0];
const need = (hc: HC, perms: Perm[], what: string) => {
  const { ctx } = callOf(hc);
  if (!perms.some((p) => ctx.perms.has(p))) throw invalid(`${what} isn't open to this key's owner.`);
  return ctx;
};
const money = (v: bigint, what: string, min: number, max: number) => {
  if (v < BigInt(min) || v > BigInt(max)) throw invalid(`${what} must be ${min.toLocaleString("en-GB")} to ${max.toLocaleString("en-GB")}.`);
  return Number(v);
};

/** The decision and appeal fields of an order (C-EDU-075). */
export const appealFields = (o: typeof s.purchases.$inferSelect) => ({
  decidedAt: ts(o.decidedAt), appealClosesAt: o.decidedAt ? ts(appealCloses(o.decidedAt)) : undefined, appealedAt: ts(o.appealedAt),
  appealReason: opt(o.appealReason), appealOutcome: opt(o.appealOutcome), appealNote: opt(o.appealNote),
});
async function orderOut(schoolId: string, id: string, viewer: string, manager: boolean) {
  const [x] = await db.select({ p: s.purchases, title: s.listings.title, kind: s.listings.kind, content: s.listings.digitalContent }).from(s.purchases).innerJoin(s.listings, eq(s.listings.id, s.purchases.listingId)).where(eq(s.purchases.id, id));
  if (!x || !orderVisible(x.p, schoolId, viewer)) return undefined;
  const o = x.p;
  if (o.schoolId !== schoolId) manager = false;
  return { id: o.id, listingId: o.listingId, listingTitle: x.title, buyerId: o.buyerId, sellerId: o.sellerId, amount: big(o.amount), fee: big(o.fee), state: o.state, handedOverAt: ts(o.handedOverAt), disputeReason: opt(o.disputeReason), resolution: opt(o.resolution), createdAt: ts(o.createdAt),
    ...appealFields(o), kind: x.kind, crossSchool: o.buyerSchoolId != null, digitalContent: x.kind === "digital" && mayReadDigital(viewer, o.sellerId, manager, o.buyerId === viewer ? [o.state] : []) ? opt(x.content) : undefined };
}
async function walletOut(w: typeof s.wallets.$inferSelect) {
  const u = await db.query.users.findFirst({ where: eq(s.users.id, w.userId), columns: { name: true } });
  return { id: w.id, userId: w.userId, ownerName: u?.name ?? "", balance: big(await balanceOf(w.id)), dailyLimit: bigOpt(w.dailyLimit), approveAbove: bigOpt(w.approveAbove), sellingAllowed: w.sellingAllowed, frozen: w.frozen, frozenReason: opt(w.frozenReason) };
}
const topupOut = (t: typeof s.walletTopups.$inferSelect) => ({ id: t.id, walletId: t.walletId, amount: big(t.amount), method: t.method, status: t.status, createdAt: ts(t.createdAt), clearedAt: ts(t.clearedAt) });
async function runsOut(where: SQL) {
  const runs = await db.select().from(s.payrollRuns).where(where).orderBy(desc(s.payrollRuns.month));
  const sums = runs.length ? await db.select({ id: s.payslips.runId, n: count(), gross: sql<string>`coalesce(sum(${s.payslips.gross}),0)`, net: sql<string>`coalesce(sum(${s.payslips.net}),0)` }).from(s.payslips).where(inArray(s.payslips.runId, runs.map((r) => r.id))).groupBy(s.payslips.runId) : [];
  return runs.map((r) => { const x = sums.find((y) => y.id === r.id); return { id: r.id, month: r.month, status: r.status, payslipCount: x?.n ?? 0, grossTotal: big(x?.gross), netTotal: big(x?.net), paidAt: ts(r.paidAt) }; });
}
const paymentOut = (p: typeof s.platformPayments.$inferSelect) => ({ id: p.id, kind: p.kind, apiPlan: opt(p.apiPlan), invoiceId: opt(p.invoiceId), credits: opt(p.credits), amount: big(p.amount), reference: p.reference, method: p.method, status: p.status, note: opt(p.note), createdAt: ts(p.createdAt) });

/** Money steps on the developer API, allowed by the owner on 22 Dec (D-EDU-108 amendment). Each runs the screen's own action. */
export function batch7Routes(r: ConnectRouter) {
  r.service(OrderService, {
    async buy(req, hc) {
      const ctx = need(hc, ["market.use"], "Buying");
      const listingId = uuid(req.listingId, "listing_id", true)!;
      const before = new Set((await db.select({ id: s.purchases.id }).from(s.purchases).where(and(eq(s.purchases.buyerId, ctx.user.id), eq(s.purchases.listingId, listingId)))).map((x) => x.id));
      const note = await runAction(buy, { listingId });
      const made = (await db.select({ id: s.purchases.id }).from(s.purchases).where(and(eq(s.purchases.buyerId, ctx.user.id), eq(s.purchases.listingId, listingId)))).find((x) => !before.has(x.id));
      if (!made) throw notFound("The order was made but couldn't be read back.");
      return { order: await orderOut(ctx.school.id, made.id, ctx.user.id, ctx.perms.has("market.manage")), note };
    },
    async orderStep(req, hc) {
      const ctx = need(hc, ["market.use"], "Orders");
      const id = uuid(req.orderId, "order_id", true)!;
      if (!["handed_over", "received", "cancel", "dispute", "respond"].includes(req.step)) throw invalid("step must be handed_over, received, cancel, dispute or respond.");
      if (!(await orderOut(ctx.school.id, id, ctx.user.id, ctx.perms.has("market.manage")))) throw notFound("No order with that id.");
      const note = await runAction(orderAction, { purchaseId: id, step: req.step, text: req.text ?? "" });
      return { order: await orderOut(ctx.school.id, id, ctx.user.id, ctx.perms.has("market.manage")), note };
    },
    async resolveDispute(req, hc) {
      const ctx = need(hc, ["market.manage"], "Deciding disputes");
      const id = uuid(req.orderId, "order_id", true)!;
      if (!["buyer", "seller"].includes(req.winner)) throw invalid("winner must be buyer or seller.");
      const note = await runAction(resolveDispute, { purchaseId: id, winner: req.winner, reason: req.reason });
      return { order: await orderOut(ctx.school.id, id, ctx.user.id, ctx.perms.has("market.manage")), note };
    },
    async appealDecision(req, hc) {
      const ctx = need(hc, ["market.use"], "Appeals");
      const id = uuid(req.orderId, "order_id", true)!;
      if (!(await orderOut(ctx.school.id, id, ctx.user.id, false))) throw notFound("No order with that id.");
      const note = await runAction(appealDecision, { purchaseId: id, reason: req.reason });
      return { order: await orderOut(ctx.school.id, id, ctx.user.id, ctx.perms.has("market.manage")), note };
    },
    async decideAppeal(req, hc) {
      const ctx = need(hc, ["market.manage"], "Deciding appeals");
      const id = uuid(req.orderId, "order_id", true)!;
      const note = await runAction(decideAppeal, { purchaseId: id, outcome: req.uphold ? "upheld" : "overturned", note: req.note });
      return { order: await orderOut(ctx.school.id, id, ctx.user.id, true), note };
    },
  });

  r.service(WalletService, {
    async listWallets(req, hc) {
      const ctx = need(hc, ["wallet.use", "wallet.manage"], "Wallets"), p = page(req.page);
      if (!ctx.perms.has("wallet.manage")) return { wallets: [await walletOut(await ensureWallet(ctx.user.id, ctx.school.id))], page: pageInfo(p, 1, 1) };
      const [rows, [{ n }]] = await Promise.all([
        db.select().from(s.wallets).where(eq(s.wallets.schoolId, ctx.school.id)).orderBy(s.wallets.createdAt).limit(p.limit).offset(p.offset),
        db.select({ n: count() }).from(s.wallets).where(eq(s.wallets.schoolId, ctx.school.id)),
      ]);
      return { wallets: await Promise.all(rows.map(walletOut)), page: pageInfo(p, rows.length, n) };
    },
    async listTopups(req, hc) {
      const ctx = need(hc, ["wallet.use", "wallet.manage"], "Wallets"), p = page(req.page);
      const where: SQL[] = [eq(s.walletTopups.schoolId, ctx.school.id)];
      if (!ctx.perms.has("wallet.manage")) where.push(eq(s.walletTopups.walletId, (await ensureWallet(ctx.user.id, ctx.school.id)).id));
      if (req.status) {
        if (!["pending", "cleared", "failed"].includes(req.status)) throw invalid("status must be pending, cleared or failed.");
        where.push(eq(s.walletTopups.status, req.status as "pending"));
      }
      const [rows, [{ n }]] = await Promise.all([
        db.select().from(s.walletTopups).where(and(...where)).orderBy(desc(s.walletTopups.createdAt)).limit(p.limit).offset(p.offset),
        db.select({ n: count() }).from(s.walletTopups).where(and(...where)),
      ]);
      return { topups: rows.map(topupOut), page: pageInfo(p, rows.length, n) };
    },
    async requestTopup(req, hc) {
      const ctx = need(hc, ["wallet.use"], "Top-ups");
      const w = await ensureWallet(ctx.user.id, ctx.school.id);
      const before = new Set((await db.select({ id: s.walletTopups.id }).from(s.walletTopups).where(eq(s.walletTopups.walletId, w.id))).map((x) => x.id));
      const note = await runAction(requestTopup, { walletId: w.id, amount: money(req.amount, "amount", 500, 2_000_000), method: req.method, phone: req.phone ?? "" });
      const t = (await db.select().from(s.walletTopups).where(eq(s.walletTopups.walletId, w.id))).find((x) => !before.has(x.id));
      if (!t) throw notFound("The top-up was asked for but couldn't be read back.");
      return { topup: topupOut(t), note };
    },
    async confirmTopup(req, hc) {
      const ctx = need(hc, ["wallet.manage"], "Confirming top-ups");
      const id = uuid(req.topupId, "topup_id", true)!;
      const note = await runAction(confirmTopup, { topupId: id, fail: req.failed });
      return { topup: topupOut((await db.query.walletTopups.findFirst({ where: and(eq(s.walletTopups.id, id), eq(s.walletTopups.schoolId, ctx.school.id)) }))!), note };
    },
    async freezeWallet(req, hc) {
      const ctx = need(hc, ["wallet.manage"], "Freezing wallets");
      const id = uuid(req.walletId, "wallet_id", true)!;
      const note = await runAction(freezeWallet, { walletId: id, freeze: req.freeze, reason: req.reason ?? "" });
      return { wallet: await walletOut((await db.query.wallets.findFirst({ where: and(eq(s.wallets.id, id), eq(s.wallets.schoolId, ctx.school.id)) }))!), note };
    },
  });

  r.service(PayrollService, {
    async listPayrollRuns(_req, hc) {
      const ctx = need(hc, ["payroll.manage", "payroll.approve"], "Payroll");
      return { runs: await runsOut(eq(s.payrollRuns.schoolId, ctx.school.id)) };
    },
    async getPayrollRun(req, hc) {
      const ctx = need(hc, ["payroll.manage", "payroll.approve"], "Payroll");
      const id = uuid(req.runId, "run_id", true)!;
      const [run] = await runsOut(and(eq(s.payrollRuns.id, id), eq(s.payrollRuns.schoolId, ctx.school.id))!);
      if (!run) throw notFound("No payroll with that id.");
      const slips = await db.select().from(s.payslips).where(eq(s.payslips.runId, id)).orderBy(s.payslips.name);
      // Bank account and phone numbers never leave through the API.
      return { run, payslips: slips.map((x) => ({ id: x.id, staffId: x.membershipId, name: x.name, basic: big(x.basic), gross: big(x.gross), paye: big(x.paye), nssfEmployee: big(x.nssfEmployee), nssfEmployer: big(x.nssfEmployer), unpaidLeaveDeduction: big(x.unpaidLeaveDeduction), net: big(x.net), payMethod: x.payMethod })) };
    },
    async createPayrollRun(req, hc) {
      const ctx = need(hc, ["payroll.manage"], "Payroll");
      const note = await runAction(createRun, { month: req.month });
      const [run] = await runsOut(and(eq(s.payrollRuns.schoolId, ctx.school.id), eq(s.payrollRuns.month, req.month))!);
      return { run, note };
    },
    async advancePayrollRun(req, hc) {
      const ctx = need(hc, ["payroll.manage", "payroll.approve"], "Payroll");
      const id = uuid(req.runId, "run_id", true)!;
      if (!["recalculate", "delete", "finance", "admin", "paid"].includes(req.step)) throw invalid("step must be recalculate, delete, finance, admin or paid.");
      const note = await runAction(advanceRun, { id, step: req.step });
      const [run] = await runsOut(and(eq(s.payrollRuns.id, id), eq(s.payrollRuns.schoolId, ctx.school.id))!);
      return { run, note };
    },
  });

  r.service(BillingService, {
    async listPlatformInvoices(_req, hc) {
      const ctx = need(hc, ["settings.manage"], "EDUCOM billing");
      const rows = await db.select().from(s.platformInvoices).where(eq(s.platformInvoices.schoolId, ctx.school.id)).orderBy(desc(s.platformInvoices.periodStart));
      return { invoices: rows.map((i) => ({ id: i.id, number: i.number, planName: i.planName, periodStart: i.periodStart, periodEnd: i.periodEnd, amount: big(i.amount), vatAmount: big(i.vatAmount), dueOn: i.dueOn, status: i.status })) };
    },
    async listPlatformPayments(_req, hc) {
      const ctx = need(hc, ["settings.manage"], "EDUCOM billing");
      return { payments: (await db.select().from(s.platformPayments).where(eq(s.platformPayments.schoolId, ctx.school.id)).orderBy(desc(s.platformPayments.createdAt)).limit(200)).map(paymentOut) };
    },
    async payPlatformInvoice(req, hc) {
      const ctx = need(hc, ["settings.manage"], "EDUCOM billing");
      const id = uuid(req.invoiceId, "invoice_id", true)!;
      if (!(await db.query.platformInvoices.findFirst({ where: and(eq(s.platformInvoices.id, id), eq(s.platformInvoices.schoolId, ctx.school.id)) }))) throw notFound("No EDUCOM invoice with that id.");
      return { note: await runAction(payInvoice, { invoiceId: id, method: req.method, phone: req.phone }) };
    },
    async buySmsCredits(req, hc) {
      const ctx = need(hc, ["settings.manage"], "EDUCOM billing");
      const before = new Set((await db.select({ id: s.platformPayments.id }).from(s.platformPayments).where(eq(s.platformPayments.schoolId, ctx.school.id))).map((x) => x.id));
      const note = await runAction(buySmsCredits, { credits: req.credits, method: req.method, phone: req.phone ?? "" });
      const p = (await db.select().from(s.platformPayments).where(eq(s.platformPayments.schoolId, ctx.school.id))).find((x) => !before.has(x.id));
      return { payment: p ? paymentOut(p) : undefined, note };
    },
    async getApiPlan(_req, hc) {
      const ctx = need(hc, ["settings.manage"], "EDUCOM billing");
      const plans = await apiPlansOf(), now = currentApiPlan(ctx.school.settings.api), vat = await vatOf();
      const [u] = await db.select({ calls: s.apiUsage.calls }).from(s.apiUsage).where(and(eq(s.apiUsage.schoolId, ctx.school.id), eq(s.apiUsage.day, kampalaDay())));
      return {
        plan: now.code, until: ts(now.until), dailyCalls: BigInt(plans[now.code].daily), usedToday: BigInt(u?.calls ?? 0),
        offers: (["developer", "business"] as const).filter((k) => plans[k].price > 0).map((k) => ({ code: k, dailyCalls: BigInt(plans[k].daily), price: BigInt(vatSplit(plans[k].price, vat).total) })),
      };
    },
    async buyApiPlan(req, hc) {
      const ctx = need(hc, ["settings.manage"], "EDUCOM billing");
      if (!["developer", "business"].includes(req.plan)) throw invalid("plan must be developer or business.");
      if (!["mtn_momo", "airtel_money", "bank"].includes(req.method)) throw invalid("method must be mtn_momo, airtel_money or bank.");
      const before = new Set((await db.select({ id: s.platformPayments.id }).from(s.platformPayments).where(eq(s.platformPayments.schoolId, ctx.school.id))).map((x) => x.id));
      const note = await runAction(buyApiPlan, { plan: req.plan, method: req.method, phone: req.phone ?? "" });
      const p = (await db.select().from(s.platformPayments).where(eq(s.platformPayments.schoolId, ctx.school.id))).find((x) => !before.has(x.id));
      return { payment: p ? paymentOut(p) : undefined, note };
    },
    async cancelSmsOrder(req, hc) {
      need(hc, ["settings.manage"], "EDUCOM billing");
      return { note: await runAction(cancelSmsOrder, { id: uuid(req.paymentId, "payment_id", true) }) };
    },
  });
}
