import type { Metadata } from "next";
import { COUNTRIES } from "@/lib/currency";
import { fxOf } from "@/lib/school-currency";
import { redirect } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireCtx } from "@/lib/auth";
import { plans, usage, vatOf } from "@/lib/billing";
import { platformVatMonths } from "@/lib/tax";
import { longMonth } from "@/lib/tax-rules";
import { FEATURES } from "@/lib/rbac";
import { STATUS_LABEL, type SubStatus } from "@/lib/billing-rules";
import { isSystemStaff } from "@/lib/chain-rules";
import { formatUGX } from "@/lib/money";
import { ActionForm, Submit } from "@/components/action-form";
import { QuickForm } from "@/components/quick-form";
import { decidePlatformPayment, giveSmsCredits, recordSchoolPayment, runBillingNow, saveApiPlans, saveFxRates, savePlan, saveSmsSettings, saveVat, setSchoolPlan } from "./actions";
import { apiPlansOf, payToOf, pendingPlatformPayments, smsPriceOf } from "@/lib/platform-pay";

export const metadata: Metadata = { title: "School billing" };
const limit = (n: number | null) => (n === null ? "Unlimited" : n.toLocaleString("en-GB"));

/** EDUCOM's billing of schools: plans, each school's subscription, and EDUCOM's invoices to schools. */
export default async function PlatformBilling() {
  const ctx = await requireCtx();
  if (!ctx.user.systemRole) redirect("/dashboard");
  const staff = isSystemStaff(ctx.user.systemRole);
  const master = ctx.user.systemRole === "system_master";
  const apiPlans = await apiPlansOf();
  const fx = await fxOf();
  const [all, subs, invoices, vat, vatMonths, waiting, sms, payTo] = await Promise.all([
    plans(),
    db.select({ sub: s.schoolSubscriptions, plan: s.subscriptionPlans, school: s.schools }).from(s.schools)
      .leftJoin(s.schoolSubscriptions, eq(s.schoolSubscriptions.schoolId, s.schools.id))
      .leftJoin(s.subscriptionPlans, eq(s.subscriptionPlans.id, s.schoolSubscriptions.planId)).orderBy(asc(s.schools.name)),
    db.select({ inv: s.platformInvoices, school: s.schools.name }).from(s.platformInvoices).innerJoin(s.schools, eq(s.schools.id, s.platformInvoices.schoolId))
      .orderBy(desc(s.platformInvoices.createdAt)).limit(50),
    vatOf(),
    staff ? platformVatMonths() : Promise.resolve([]),
    staff ? pendingPlatformPayments() : Promise.resolve([]),
    smsPriceOf(), payToOf(),
  ]);
  const moduleKeys = Object.keys(FEATURES);
  const use = new Map(await Promise.all(subs.map(async (r) => [r.school.id, await usage(r.school.id)] as const)));
  const planOpts = all.filter((p) => p.isActive).map((p) => ({ value: p.code, label: p.name }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="h1">School billing</h1><p className="muted">EDUCOM&apos;s plans for schools, each school&apos;s subscription, and EDUCOM&apos;s invoices to schools. Amounts in UGX.</p></div>
        {staff && <ActionForm action={runBillingNow}><Submit className="btn-secondary">Run billing now</Submit></ActionForm>}
      </div>

      <section className="card space-y-3">
        <h2 className="h2">Plans</h2>
        <table className="table text-sm"><thead><tr><th>Plan</th><th>Per month</th><th>Students</th><th>Staff</th><th>Trial</th><th>Modules</th><th>Status</th></tr></thead>
          <tbody>{all.map((p) => (
            <tr key={p.id}><td className="font-medium">{p.name}</td>
              <td>{p.priceMonthlyUgx !== null ? `${formatUGX(p.priceMonthlyUgx)}${p.priceMonthlyUsd ? ` (US$${p.priceMonthlyUsd})` : ""}` : p.code === "trial" ? "Free" : "Agreed per school"}</td>
              <td>{limit(p.maxStudents)}</td><td>{limit(p.maxStaff)}</td><td>{p.trialDays ? `${p.trialDays} days` : "–"}</td>
              <td className="text-xs">{p.features.length ? `${p.features.length} of ${moduleKeys.length}` : "All"}</td><td>{p.isActive ? "Offered" : "Hidden"}</td></tr>))}</tbody></table>
        <p className="muted text-xs">Annual billing is charged as ten months. The starting prices and limits were set from the spec&apos;s ranges; a System Master can change them.</p>
        {master && all.map((p) => (
          <details key={p.id} className="text-sm"><summary className="cursor-pointer">Edit {p.name}</summary>
            <QuickForm action={savePlan} reset={false} hidden={{ id: p.id }} cols={3} submit="Save plan" fields={[
              { name: "name", label: "Name", required: true, defaultValue: p.name },
              { name: "priceMonthlyUgx", label: "Price per month (UGX, blank = free or agreed)", defaultValue: p.priceMonthlyUgx ?? "" },
              { name: "priceMonthlyUsd", label: "Reference price (US$)", defaultValue: p.priceMonthlyUsd ?? "" },
              { name: "maxStudents", label: "Student limit (blank = unlimited)", defaultValue: p.maxStudents ?? "" },
              { name: "maxStaff", label: "Staff limit (blank = unlimited)", defaultValue: p.maxStaff ?? "" },
              ...(p.code === "trial" ? [{ name: "trialDays", label: "Trial days", defaultValue: p.trialDays ?? 30 }] : []),
              { name: "isActive", label: "Offered to schools", type: "checkbox" as const, defaultValue: p.isActive ? 1 : undefined },
              ...moduleKeys.map((k) => ({ name: `module.${k}`, label: `Includes ${FEATURES[k].label}`, type: "checkbox" as const, defaultValue: !p.features.length || p.features.includes(k) ? 1 : undefined })),
            ]} /></details>))}
        <p className="muted text-xs">A plan that includes every module, or none ticked, gives schools everything. A module left out is hidden from the school&apos;s staff, parents and students; EDUCOM staff still see it.</p>
      </section>

      <section className="card space-y-3">
        <h2 className="h2">VAT on invoices to schools</h2>
        <p className="text-sm">{vat.rate ? `VAT ${vat.rate}%, ${vat.pricesIncludeVat ? "included in plan prices" : "added on top of plan prices"}${vat.tin ? `, TIN ${vat.tin}` : ""}.` : "No VAT is charged on invoices to schools."} Changes apply to invoices issued from then on.</p>
        {master && (
          <ActionForm action={saveVat} className="grid gap-3 sm:grid-cols-3">
            <div><label className="label">VAT rate (%), 0 = none</label><input name="rate" type="number" step="0.01" min={0} max={50} defaultValue={vat.rate} className="input" /></div>
            <div><label className="label">EDUCOM&apos;s TIN (shown on invoices)</label><input name="tin" defaultValue={vat.tin ?? ""} maxLength={30} className="input" /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="pricesIncludeVat" defaultChecked={vat.pricesIncludeVat} /> Plan prices already include VAT</label>
            <div className="sm:col-span-3"><Submit>Save VAT</Submit></div>
          </ActionForm>
        )}
        <p className="muted text-xs">Uganda&apos;s standard VAT rate is 18%. Whether EDUCOM charges VAT, and at what rate, is the company&apos;s decision with its tax adviser.</p>
        {staff && vatMonths.length > 0 && (
          <div className="overflow-x-auto"><h3 className="font-medium">VAT by month (C-EDU-045)</h3><p className="muted text-xs">By the month each invoice was issued, void invoices left out. Download a month for EDUCOM&apos;s VAT return.</p>
            <table className="table text-sm"><thead><tr><th>Month</th><th className="text-right">Invoices</th><th className="text-right">Total billed</th><th className="text-right">VAT</th><th /></tr></thead>
              <tbody>{vatMonths.map((r) => <tr key={r.month}><td>{longMonth(r.month)}</td><td className="text-right">{r.count}</td><td className="text-right tabular-nums">{formatUGX(r.gross)}</td><td className="text-right tabular-nums">{formatUGX(r.tax)}</td><td><a className="btn-secondary btn-sm" href={`/api/platform/vat?month=${r.month}`}>Excel</a></td></tr>)}</tbody></table></div>
        )}
      </section>

      <section className="card space-y-3">
        <h2 className="h2">Schools</h2>
        <table className="table text-sm"><thead><tr><th>School</th><th>Plan</th><th>Status</th><th>Students</th><th>Staff</th><th>Period or trial</th></tr></thead>
          <tbody>{subs.map(({ sub, plan, school }) => {
            const u = use.get(school.id)!;
            return (
              <tr key={school.id}><td className="font-medium">{school.name} <span className="muted text-xs">{school.code}</span></td>
                <td>{plan?.name ?? "None"}{sub?.customPriceUgx ? <span className="muted text-xs"> · {formatUGX(sub.customPriceUgx)}</span> : null}{sub && sub.cycle === "annual" ? <span className="muted text-xs"> · annual</span> : null}</td>
                <td>{sub ? STATUS_LABEL[sub.status as SubStatus] : "–"}</td>
                <td className="tabular-nums">{u.students}{plan?.maxStudents ? ` / ${plan.maxStudents}` : ""}</td>
                <td className="tabular-nums">{u.staff}{plan?.maxStaff ? ` / ${plan.maxStaff}` : ""}</td>
                <td>{sub?.status === "trialing" ? (sub.trialEndsOn ? `Trial ends ${sub.trialEndsOn}` : "Open-ended pilot") : sub?.currentPeriodStart ? `${sub.currentPeriodStart} to ${sub.currentPeriodEnd}` : "–"}</td></tr>);
          })}</tbody></table>
        {staff && <QuickForm action={setSchoolPlan} title="Change a school's plan" cols={3} submit="Change plan" fields={[
          { name: "schoolId", label: "School", type: "select", required: true, options: subs.map((r) => ({ value: r.school.id, label: r.school.name })) },
          { name: "planCode", label: "Plan", type: "select", required: true, options: planOpts },
          { name: "cycle", label: "Billing", type: "select", required: true, defaultValue: "monthly", options: [{ value: "monthly", label: "Monthly" }, { value: "annual", label: "Annual (10 months' price)" }] },
          { name: "customPriceUgx", label: "Agreed price per period (UGX, optional; required for Enterprise)" },
          { name: "note", label: "Note", wide: true },
        ]} />}
        {staff && <p className="muted text-xs">A paid plan starts a billing period today and issues its first invoice, due in 14 days. Unpaid invoices of the old plan are voided. Overdue schools become &quot;Payment overdue&quot; 7 days after the due date and read-only 21 days after.</p>}
      </section>

      <section className="card space-y-3">
        <h2 className="h2">Payments to EDUCOM waiting</h2>
        <p className="muted text-xs">Bank transfers, and mobile money while EDUCOM&apos;s account isn&apos;t connected, wait here until someone confirms the money arrived. Confirming adds SMS credits or marks the invoice paid. Mobile money through a connected account confirms itself.</p>
        {!waiting.length ? <p className="muted text-sm">Nothing waiting.</p> : <table className="table text-sm"><thead><tr><th>Reference</th><th>School</th><th>For</th><th>Amount</th><th>How</th><th>Asked</th><th /></tr></thead>
          <tbody>{waiting.map(({ p, school, invoice }) => (
            <tr key={p.id}><td className="font-mono text-xs">{p.reference}</td><td>{school}</td><td>{p.kind === "sms_credits" ? `${(p.credits ?? 0).toLocaleString("en-GB")} SMS credits` : p.kind === "api_plan" ? `${p.apiPlan === "business" ? "Business" : "Developer"} API plan, 30 days` : `Invoice ${invoice ?? ""}`}</td>
              <td className="tabular-nums">{formatUGX(p.amount)}</td><td>{p.method}{p.payerPhone ? <span className="muted block text-xs">{p.payerPhone}</span> : null}</td><td className="text-xs">{p.createdAt.toLocaleString("en-GB", { timeZone: "Africa/Kampala", dateStyle: "medium", timeStyle: "short" })}</td>
              <td className="text-right">{!p.providerRef || p.providerRef.startsWith("SBX-") ? (
                <ActionForm action={decidePlatformPayment} className="flex flex-wrap justify-end gap-1">
                  <input type="hidden" name="id" value={p.id} />
                  <input name="note" placeholder="Bank ref, or why not" className="input w-36 py-1 text-xs" />
                  <button name="outcome" value="paid" className="btn-secondary btn-sm">Money arrived</button>
                  <button name="outcome" value="failed" className="btn-secondary btn-sm">Turn down</button>
                </ActionForm>) : <span className="muted text-xs">Waiting for the network</span>}</td></tr>))}</tbody></table>}
        {staff && <QuickForm action={giveSmsCredits} title="Give SMS credits without payment" cols={3} submit="Give credits" fields={[
          { name: "schoolId", label: "School", type: "select", required: true, options: subs.map((r) => ({ value: r.school.id, label: r.school.name })) },
          { name: "credits", label: "Credits", required: true },
          { name: "reason", label: "Why", required: true },
        ]} />}
      </section>

      <section className="card space-y-3" aria-labelledby="api-plans">
        <h2 id="api-plans" className="h2">Developer API plans</h2>
        <p className="text-sm">Calls a school&apos;s keys may make in a Kampala day. Free: {apiPlans.free.daily.toLocaleString("en-GB")}. Developer: {apiPlans.developer.daily.toLocaleString("en-GB")}{apiPlans.developer.price ? ` for ${formatUGX(apiPlans.developer.price)} a month` : " (no price set, not for sale)"}. Business: {apiPlans.business.daily.toLocaleString("en-GB")}{apiPlans.business.price ? ` for ${formatUGX(apiPlans.business.price)} a month` : " (no price set, not for sale)"}. VAT follows the setting above.</p>
        {master && (
          <ActionForm action={saveApiPlans} className="grid gap-3 sm:grid-cols-3">
            <div><label className="label" htmlFor="api-free">Free: calls a day</label><input id="api-free" name="freeDaily" type="number" min={100} defaultValue={apiPlans.free.daily} className="input" /></div>
            <div><label className="label" htmlFor="api-dev">Developer: calls a day</label><input id="api-dev" name="developerDaily" type="number" min={100} defaultValue={apiPlans.developer.daily} className="input" /></div>
            <div><label className="label" htmlFor="api-devp">Developer: price a month (UGX), 0 = not for sale</label><input id="api-devp" name="developerPrice" type="number" min={0} defaultValue={apiPlans.developer.price} className="input" /></div>
            <div><label className="label" htmlFor="api-bus">Business: calls a day</label><input id="api-bus" name="businessDaily" type="number" min={100} defaultValue={apiPlans.business.daily} className="input" /></div>
            <div><label className="label" htmlFor="api-busp">Business: price a month (UGX), 0 = not for sale</label><input id="api-busp" name="businessPrice" type="number" min={0} defaultValue={apiPlans.business.price} className="input" /></div>
            <div className="flex items-end"><Submit>Save API plans</Submit></div>
          </ActionForm>
        )}
      </section>

      <section className="card space-y-3" aria-labelledby="fx">
        <h2 id="fx" className="h2">Exchange rates for schools outside Uganda</h2>
        <p className="text-sm">UGX for one unit of each currency{fx.setOn ? `, set on ${fx.setOn}` : ""}. EDUCOM uses them only to check money-laundering limits and show EDUCOM-wide figures; a school&apos;s own money stays in its currency. A currency with no rate is left out of those checks.</p>
        <table className="table text-sm"><thead><tr><th>Currency</th><th>UGX for 1</th></tr></thead>
          <tbody>{COUNTRIES.filter((c) => c.currency !== "UGX").map((c) => <tr key={c.currency}><td>{c.currency} · {c.currencyName}</td><td className="tabular-nums" data-testid={`fx-${c.currency}`}>{fx.rates[c.currency] ?? "Not set"}</td></tr>)}</tbody></table>
        {master && (
          <ActionForm action={saveFxRates} className="grid gap-3 sm:grid-cols-3">
            {COUNTRIES.filter((c) => c.currency !== "UGX").map((c) => <div key={c.currency}><label className="label" htmlFor={`fx-in-${c.currency}`}>{c.currency}: UGX for 1 (blank = not set)</label><input id={`fx-in-${c.currency}`} name={`fx_${c.currency}`} type="number" step="any" min={0} defaultValue={fx.rates[c.currency] ?? ""} className="input" /></div>)}
            <div className="flex items-end"><Submit>Save exchange rates</Submit></div>
          </ActionForm>
        )}
      </section>

      <section className="card space-y-3">
        <h2 className="h2">SMS credit price and bank details</h2>
        <p className="text-sm">{sms.pricePerCredit ? `${formatUGX(sms.pricePerCredit)} per credit, at least ${sms.minCredits.toLocaleString("en-GB")} per order. VAT follows the setting above.` : "No price set, so schools can't buy SMS credits yet."}</p>
        {master && (
          <ActionForm action={saveSmsSettings} className="grid gap-3 sm:grid-cols-2">
            <div><label className="label" htmlFor="sms-price">Price per credit (UGX), 0 = not for sale</label><input id="sms-price" name="pricePerCredit" type="number" min={0} max={1000} defaultValue={sms.pricePerCredit} className="input" /></div>
            <div><label className="label" htmlFor="sms-min">Smallest order (credits)</label><input id="sms-min" name="minCredits" type="number" min={1} max={100000} defaultValue={sms.minCredits} className="input" /></div>
            <div className="sm:col-span-2"><label className="label" htmlFor="pay-to">How schools pay EDUCOM by bank (shown to school admins)</label><textarea id="pay-to" name="payTo" rows={3} maxLength={500} defaultValue={payTo} className="input" placeholder="Bank, account name, account number, branch" /></div>
            <div className="sm:col-span-2"><Submit>Save SMS price and bank details</Submit></div>
          </ActionForm>
        )}
      </section>

      <section className="card space-y-3">
        <h2 className="h2">Invoices to schools</h2>
        {!invoices.length && <p className="muted text-sm">No invoices yet.</p>}
        {invoices.length > 0 && <table className="table text-sm"><thead><tr><th>Invoice</th><th>School</th><th>Plan and period</th><th>Amount</th><th>Due</th><th>Status</th><th /></tr></thead>
          <tbody>{invoices.map(({ inv, school }) => (
            <tr key={inv.id}><td className="font-mono text-xs">{inv.number}</td><td>{school}</td><td>{inv.planName} · {inv.periodStart} to {inv.periodEnd}</td>
              <td className="tabular-nums">{formatUGX(inv.amount)}{inv.vatAmount > 0 && <span className="muted block text-xs">incl. VAT {formatUGX(inv.vatAmount)} ({Number(inv.vatRate)}%)</span>}</td><td>{inv.dueOn}</td>
              <td className="capitalize">{inv.status}{inv.paymentMethod ? <span className="muted text-xs"> · {inv.paymentMethod}{inv.paymentRef ? ` ${inv.paymentRef}` : ""}</span> : null}</td>
              <td className="text-right">{staff && inv.status === "unpaid" && (
                <ActionForm action={recordSchoolPayment} className="flex flex-wrap justify-end gap-1">
                  <input type="hidden" name="invoiceId" value={inv.id} />
                  <select name="method" className="input w-auto py-1 text-xs"><option value="bank">Bank</option><option value="mtn_momo">MTN MoMo</option><option value="airtel_money">Airtel Money</option><option value="cash">Cash</option></select>
                  <input name="ref" placeholder="Reference" className="input w-28 py-1 text-xs" />
                  <Submit className="btn-secondary btn-sm">Mark paid</Submit>
                </ActionForm>)}</td></tr>))}</tbody></table>}
        <p className="muted text-xs">Schools can pay an invoice by mobile money in EDUCOM once EDUCOM&apos;s MTN or Airtel account is connected; until then payments are recorded here or confirmed above.</p>
      </section>
    </div>
  );
}
