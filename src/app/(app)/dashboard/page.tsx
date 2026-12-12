import type { Metadata } from "next";
import Link from "next/link";
import { and, count, desc, eq, notInArray, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { currentTerm } from "@/lib/queries";
import { ledgerBalances } from "@/lib/fees";
import { formatUGX } from "@/lib/money";

export const metadata: Metadata = { title: "Dashboard" };

export default async function Dashboard() {
  const ctx = await requirePage("students.view", "fees.view", "audit.view", "settings.manage");
  const sid = ctx.school.id;
  const term = await currentTerm(sid);
  const [[students], [apps], money, recent] = await Promise.all([
    db.select({ n: count() }).from(s.students).where(and(eq(s.students.schoolId, sid), eq(s.students.status, "active"))),
    db.select({ n: count() }).from(s.applications).where(and(eq(s.applications.schoolId, sid), notInArray(s.applications.status, ["enrolled", "rejected"]))),
    term && ctx.perms.has("fees.view")
      ? db.select({
          billed: sql<string>`coalesce(sum(${s.invoices.amount} - ${s.invoices.discount}),0)`,
          paid: sql<string>`coalesce((select sum(p.amount) from payments p join invoices i on i.id = p.invoice_id where p.status = 'cleared' and i.term_id = ${term.id}),0)`,
        }).from(s.invoices).where(and(eq(s.invoices.schoolId, sid), eq(s.invoices.termId, term.id))).then((r) => r[0])
      : null,
    ctx.perms.has("audit.view")
      ? db.select().from(s.auditLogs).where(eq(s.auditLogs.schoolId, sid)).orderBy(desc(s.auditLogs.createdAt)).limit(8)
      : [],
  ]);
  const balances = ctx.perms.has("fees.view") ? await ledgerBalances(sid) : null;

  const stats = [
    { label: "Active students", value: String(students.n), href: "/students" },
    { label: "Open applications", value: String(apps.n), href: "/admissions" },
    ...(money ? [
      { label: `Billed · ${term?.name} ${term?.year}`, value: formatUGX(Number(money.billed)), href: "/fees" },
      { label: "Collected", value: `${formatUGX(Number(money.paid))} (${Number(money.billed) ? Math.round((Number(money.paid) / Number(money.billed)) * 100) : 0}%)`, href: "/fees" },
    ] : []),
    ...(balances ? [{ label: "Held in escrow, owed to school", value: formatUGX(balances.owedToSchool), href: "/fees" }] : []),
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Good day, {ctx.user.name.split(" ")[0]}</h1>
        <p className="muted">{term ? `${term.name}, ${term.year}` : "No active academic year. Set one up in Settings."}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((x) => (
          <Link key={x.label} href={x.href} className="card hover:border-brand-500">
            <div className="text-xs font-medium uppercase tracking-wide text-stone-500">{x.label}</div>
            <div className="mt-2 text-2xl font-semibold tabular-nums">{x.value}</div>
          </Link>
        ))}
      </div>
      {recent.length > 0 && (
        <div className="card">
          <h2 className="h2 mb-3">Recent activity</h2>
          <ul className="space-y-1 text-sm">
            {recent.map((r) => (
              <li key={r.id} className="flex justify-between gap-4">
                <span className="font-mono text-xs">{r.action}</span>
                <span className="text-xs text-stone-500">{r.createdAt.toLocaleString("en-UG", { timeZone: "Africa/Kampala" })}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
