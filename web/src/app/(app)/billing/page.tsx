import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { subscriptionOf, usage } from "@/lib/billing";
import { STATUS_LABEL, type SubStatus } from "@/lib/billing-rules";
import { formatUGX } from "@/lib/money";
import { FEATURES } from "@/lib/rbac";
import { Stat } from "@/components/waiting";
import { vatOf } from "@/lib/billing";
import { apiPlansOf, mobileConnected, payToOf, smsPriceOf } from "@/lib/platform-pay";
import { and } from "drizzle-orm";
import { API_PLAN_LABEL, PAY_STATUS_LABEL, SMS_PACKS, currentApiPlan, kampalaDay } from "@/lib/platform-pay-rules";
import { vatSplit } from "@/lib/billing-rules";
import { BuyApiPlan, BuySms, CancelOrder, PayInvoice } from "./forms";
import { fill } from "@/lib/i18n-dict";
import { getLoc, getT } from "@/lib/i18n";
import { valueLabel } from "@/lib/i18n-format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Billing") };
}
const cap = (n: number | null) => (n === null ? "unlimited" : n.toLocaleString("en-GB"));

/** The school's own view of its EDUCOM plan, usage and invoices. */
export default async function Billing() {
  const { t } = await getT();
  const loc = await getLoc();
  const ctx = await requirePage("settings.manage");
  const [cur, u, invoices, price, vat, payTo, orders] = await Promise.all([
    subscriptionOf(ctx.school.id), usage(ctx.school.id),
    db.select().from(s.platformInvoices).where(eq(s.platformInvoices.schoolId, ctx.school.id)).orderBy(desc(s.platformInvoices.createdAt)),
    smsPriceOf(), vatOf(), payToOf(),
    db.select().from(s.platformPayments).where(eq(s.platformPayments.schoolId, ctx.school.id)).orderBy(desc(s.platformPayments.createdAt)).limit(20),
  ]);
  const networks = ([["mtn_momo", "MTN MoMo"], ["airtel_money", "Airtel Money"]] as const).filter(([m]) => mobileConnected(m)).map(([value, label]) => ({ value, label }));
  const waitingFor = new Set(orders.filter((o) => o.status === "pending" && o.invoiceId).map((o) => o.invoiceId));
  const unpaid = invoices.filter((i) => i.status === "unpaid");
  const apiPlans = await apiPlansOf(), apiNow = currentApiPlan(ctx.school.settings.api);
  const [usedRow] = await db.select({ calls: s.apiUsage.calls }).from(s.apiUsage).where(and(eq(s.apiUsage.schoolId, ctx.school.id), eq(s.apiUsage.day, kampalaDay())));
  const apiToday = usedRow?.calls ?? 0;
  const apiOffers = (["developer", "business"] as const).filter((k) => apiPlans[k].price > 0).map((k) => ({ code: k, label: t(API_PLAN_LABEL[k]), daily: apiPlans[k].daily, total: vatSplit(apiPlans[k].price, vat).total }));
  return (
    <div className="space-y-6">
      <div><h1 className="h1">{t("Billing")}</h1><p className="muted">{ctx.school.name}{t("'s EDUCOM plan, what it allows, and EDUCOM's invoices to the school.")}</p></div>
      {!cur ? <p className="card muted">{t("No plan is set for this school yet. EDUCOM will set one up.")}</p> : (<>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label={t("Plan")} value={cur.plan.name} hint={t(STATUS_LABEL[cur.sub.status as SubStatus])} />
          <Stat label={t("Active students")} value={u.students} hint={fill(t("Plan allows %s"), cap(cur.plan.maxStudents))} />
          <Stat label={t("Staff")} value={u.staff} hint={fill(t("Plan allows %s"), cap(cur.plan.maxStaff))} />
          <Stat label={t("To pay")} value={formatUGX(unpaid.reduce((a, i) => a + i.amount, 0))} hint={unpaid.length ? fill(t("Oldest due %s"), unpaid.map((i) => i.dueOn).sort()[0]) : t("Nothing due")} />
        </div>
        <section className="card text-sm">
          {cur.sub.status === "trialing" && <p>{cur.sub.trialEndsOn ? fill(t("Your free trial runs until %s."), cur.sub.trialEndsOn) : t("Your school is an EDUCOM pilot: the free trial has no end date for now.")}{" "}{t("EDUCOM will agree a plan with you before it ends.")}</p>}
          {cur.sub.status === "active" && <p>{t("Current period:")}{" "}{cur.sub.currentPeriodStart} to {cur.sub.currentPeriodEnd}{t(", billed")}{" "}{cur.sub.cycle === "annual" ? "yearly" : "monthly"}.</p>}
          {cur.sub.status === "past_due" && <p className="text-red-700">{t("An EDUCOM invoice is overdue. EDUCOM becomes read-only for the school 21 days after the due date.")}</p>}
          {cur.sub.status === "suspended" && <p className="text-red-700">{t("EDUCOM is read-only for the school until the overdue invoice is paid.")}</p>}
          <p className="mt-2">{cur.plan.features.length
            ? <>{t("Your plan includes:")}{" "}{cur.plan.features.map((k) => FEATURES[k]?.label ?? k).join(", ")}{t(". Not included:")}{" "}{Object.keys(FEATURES).filter((k) => !cur.plan.features.includes(k)).map((k) => FEATURES[k].label).join(", ")}.</>
            : t("Your plan includes every EDUCOM module.")}</p>
          <p className="muted mt-2">{networks.length ? t("Pay an invoice below by mobile money, or") : t("To pay,")}{" "}{t("use the bank details")}{" "}{payTo ? "below" : t("on the invoice EDUCOM sends you")}{t(", with the invoice number as the reference.")}</p>
          {payTo && <p className="mt-2 whitespace-pre-line rounded bg-stone-50 p-2 text-xs">{payTo}</p>}
        </section>
      </>)}
      <section className="card overflow-x-auto p-0">
        <table className="table"><thead><tr><th>{t("Invoice")}</th><th>{t("Plan and period")}</th><th>{t("Amount")}</th><th>{t("Due")}</th><th>{t("Status")}</th>{networks.length > 0 && <th />}</tr></thead>
          <tbody>{invoices.map((i) => (
            <tr key={i.id}><td className="font-mono text-xs">{i.number}</td><td>{i.planName} · {i.periodStart} to {i.periodEnd}</td><td className="tabular-nums">{formatUGX(i.amount)}{i.vatAmount > 0 && <span className="muted block text-xs">{t("incl. VAT")}{" "}{formatUGX(i.vatAmount)} ({Number(i.vatRate)}%)</span>}</td><td>{i.dueOn}</td><td className="capitalize">{t(valueLabel(i.status))}{waitingFor.has(i.id) && <span className="muted block text-xs">{t("Payment waiting for the network")}</span>}</td>
              {networks.length > 0 && <td>{i.status === "unpaid" && !waitingFor.has(i.id) && <PayInvoice invoiceId={i.id} networks={networks} />}</td>}</tr>))}
            {!invoices.length && <tr><td colSpan={6} className="py-8 text-center text-stone-500">{t("No invoices yet.")}</td></tr>}</tbody></table>
      </section>
      <section className="card space-y-3" id="api" aria-labelledby="api-h">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 id="api-h" className="h2">{t("Developer API plan")}</h2><span className="text-sm" data-testid="api-plan">{t(API_PLAN_LABEL[apiNow.code])}{apiNow.until ? ` until ${apiNow.until.toLocaleDateString(loc, { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Kampala" })}` : ""}</span></div>
        <p className="text-sm" data-testid="api-usage">{t("Today your keys have made")}{" "}{apiToday.toLocaleString(loc)} of {apiPlans[apiNow.code].daily.toLocaleString(loc)}{" "}{t("calls. The count starts again at midnight Kampala time.")}</p>
        {apiOffers.length ? <BuyApiPlan plans={apiOffers} networks={networks} /> : <p className="muted text-sm">{t("EDUCOM hasn't set prices for bigger API plans yet.")}</p>}
      </section>
      <section className="card space-y-3" id="sms">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="h2">{t("SMS credits")}</h2><span className="text-sm">{(ctx.school.settings.smsCredits ?? 0).toLocaleString(loc)}{" "}{t("left")}</span></div>
        {price.pricePerCredit > 0
          ? <><p className="text-sm">{formatUGX(price.pricePerCredit)}{" "}{t("per credit")}{vat.rate > 0 ? (vat.pricesIncludeVat ? ", VAT included" : ", plus VAT") : ""}{t(", at least")}{" "}{price.minCredits.toLocaleString(loc)} credits. {networks.length ? t("Mobile money adds the credits as soon as the network confirms; a bank transfer when EDUCOM confirms the money arrived.") : t("Pay by bank transfer; the credits are added when EDUCOM confirms the money arrived. Mobile money in the app starts once EDUCOM's mobile money account is connected.")}</p>
            <BuySms price={price.pricePerCredit} min={price.minCredits} vatRate={vat.rate} vatIncluded={vat.pricesIncludeVat} networks={networks} packs={SMS_PACKS} /></>
          : <p className="muted text-sm">{t("EDUCOM hasn't set a price for SMS credits yet, so they can't be bought here. Ask EDUCOM to add credits for now.")}</p>}
        {orders.length > 0 && <div className="overflow-x-auto"><table className="table text-sm"><thead><tr><th>{t("Reference")}</th><th>{t("For")}</th><th>{t("Amount")}</th><th>{t("How")}</th><th>{t("Status")}</th><th /></tr></thead>
          <tbody>{orders.map((o) => <tr key={o.id}><td className="font-mono text-xs">{o.reference}</td><td>{o.kind === "sms_credits" ? fill(t("%s SMS credits"), (o.credits ?? 0).toLocaleString(loc)) : o.kind === "api_plan" ? fill(t("%s API plan"), t(API_PLAN_LABEL[(o.apiPlan ?? "developer") as "developer"])) : t("Invoice")}</td><td className="tabular-nums">{formatUGX(o.amount)}</td>
            <td>{o.method === "bank" ? t("Bank") : o.method === "mtn_momo" ? "MTN MoMo" : "Airtel Money"}</td><td>{t(PAY_STATUS_LABEL[o.status])}{o.note && o.status !== "paid" ? <span className="muted block text-xs">{t(o.note)}</span> : null}</td>
            <td>{o.status === "pending" && (o.kind === "sms_credits" || o.kind === "api_plan") && !o.providerRef && <CancelOrder id={o.id} />}</td></tr>)}</tbody></table></div>}
      </section>
    </div>
  );
}
