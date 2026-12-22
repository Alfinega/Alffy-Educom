import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { subscriptionOf, usage } from "@/lib/billing";
import { STATUS_LABEL, type SubStatus } from "@/lib/billing-rules";
import { formatUGX } from "@/lib/money";
import { FEATURES } from "@/lib/rbac";
import { Stat } from "@/components/waiting";

export const metadata: Metadata = { title: "Billing" };
const cap = (n: number | null) => (n === null ? "unlimited" : n.toLocaleString("en-GB"));

/** The school's own view of its EDUCOM plan, usage and invoices. */
export default async function Billing() {
  const ctx = await requirePage("settings.manage");
  const [cur, u, invoices] = await Promise.all([
    subscriptionOf(ctx.school.id), usage(ctx.school.id),
    db.select().from(s.platformInvoices).where(eq(s.platformInvoices.schoolId, ctx.school.id)).orderBy(desc(s.platformInvoices.createdAt)),
  ]);
  const unpaid = invoices.filter((i) => i.status === "unpaid");
  return (
    <div className="space-y-6">
      <div><h1 className="h1">Billing</h1><p className="muted">{ctx.school.name}&apos;s EDUCOM plan, what it allows, and EDUCOM&apos;s invoices to the school.</p></div>
      {!cur ? <p className="card muted">No plan is set for this school yet. EDUCOM will set one up.</p> : (<>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Plan" value={cur.plan.name} hint={STATUS_LABEL[cur.sub.status as SubStatus]} />
          <Stat label="Active students" value={u.students} hint={`Plan allows ${cap(cur.plan.maxStudents)}`} />
          <Stat label="Staff" value={u.staff} hint={`Plan allows ${cap(cur.plan.maxStaff)}`} />
          <Stat label="To pay" value={formatUGX(unpaid.reduce((a, i) => a + i.amount, 0))} hint={unpaid.length ? `Oldest due ${unpaid.map((i) => i.dueOn).sort()[0]}` : "Nothing due"} />
        </div>
        <section className="card text-sm">
          {cur.sub.status === "trialing" && <p>{cur.sub.trialEndsOn ? `Your free trial runs until ${cur.sub.trialEndsOn}.` : "Your school is an EDUCOM pilot: the free trial has no end date for now."} EDUCOM will agree a plan with you before it ends.</p>}
          {cur.sub.status === "active" && <p>Current period: {cur.sub.currentPeriodStart} to {cur.sub.currentPeriodEnd}, billed {cur.sub.cycle === "annual" ? "yearly" : "monthly"}.</p>}
          {cur.sub.status === "past_due" && <p className="text-red-700">An EDUCOM invoice is overdue. EDUCOM becomes read-only for the school 21 days after the due date.</p>}
          {cur.sub.status === "suspended" && <p className="text-red-700">EDUCOM is read-only for the school until the overdue invoice is paid.</p>}
          <p className="mt-2">{cur.plan.features.length
            ? <>Your plan includes: {cur.plan.features.map((k) => FEATURES[k]?.label ?? k).join(", ")}. Not included: {Object.keys(FEATURES).filter((k) => !cur.plan.features.includes(k)).map((k) => FEATURES[k].label).join(", ")}.</>
            : "Your plan includes every EDUCOM module."}</p>
          <p className="muted mt-2">To pay, use the bank or mobile money details on the invoice EDUCOM sends you, with the invoice number as the reference.</p>
        </section>
      </>)}
      <section className="card overflow-x-auto p-0">
        <table className="table"><thead><tr><th>Invoice</th><th>Plan and period</th><th>Amount</th><th>Due</th><th>Status</th></tr></thead>
          <tbody>{invoices.map((i) => (
            <tr key={i.id}><td className="font-mono text-xs">{i.number}</td><td>{i.planName} · {i.periodStart} to {i.periodEnd}</td><td className="tabular-nums">{formatUGX(i.amount)}{i.vatAmount > 0 && <span className="muted block text-xs">incl. VAT {formatUGX(i.vatAmount)} ({Number(i.vatRate)}%)</span>}</td><td>{i.dueOn}</td><td className="capitalize">{i.status}</td></tr>))}
            {!invoices.length && <tr><td colSpan={5} className="py-8 text-center text-stone-500">No invoices yet.</td></tr>}</tbody></table>
      </section>
    </div>
  );
}
