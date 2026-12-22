import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { currentTerm, termsOf } from "@/lib/queries";
import { formatUGX } from "@/lib/money";
import { financeReport, monthlyTrend } from "@/lib/finance-report";
import { monthLabel } from "@/lib/finance-rules";
import { BarList, ChartCard, StatTile, TableView } from "@/components/charts";

export const metadata: Metadata = { title: "Finance reports" };

/** Fees billed and collected for a term, money in and out during it, and the last 12 months (C-EDU-041). */
export default async function FinanceReports({ searchParams }: PageProps<"/fees/reports">) {
  const ctx = await requirePage("fees.view");
  const sp = await searchParams;
  const [terms, cur] = await Promise.all([termsOf(ctx.school.id), currentTerm(ctx.school.id)]);
  const term = terms.find((t) => t.id === sp.term) ?? cur ?? terms[0];
  if (!term) return <div className="card muted">Add an academic year and terms first.</div>;
  const [r, trend] = await Promise.all([financeReport(ctx.school.id, term), monthlyTrend(ctx.school.id)]);
  const peak = Math.max(1, ...trend.flatMap((t) => [t.moneyIn, t.moneyOut]));
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><Link href="/fees" className="text-sm text-stone-500">← Fees</Link><h1 className="h1">Finance reports</h1>
          <p className="muted">Amounts in {ctx.school.currency}. Collected means payments that have cleared.</p></div>
        <div className="flex gap-2">
          <form className="flex gap-2"><select name="term" defaultValue={term.id} className="input w-auto">{terms.map((t) => <option key={t.id} value={t.id}>{t.name} {t.year}</option>)}</select><button className="btn-secondary">Show</button></form>
          <a className="btn-secondary" href={`/api/fees/report?term=${term.id}`}>Download (Excel)</a>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        <StatTile label="Due this term" value={formatUGX(r.due, ctx.school.currency)} note={`${r.invoices} invoices, ${formatUGX(r.discounts, ctx.school.currency)} in discounts`} />
        <StatTile label="Collected" value={formatUGX(r.collected, ctx.school.currency)} note={r.rate == null ? "Nothing due" : `${r.rate}% of what is due`} />
        <StatTile label="Still owed" value={formatUGX(r.outstanding, ctx.school.currency)} />
        <StatTile label={`Net, ${term.startsOn} to ${term.endsOn}`} value={formatUGX(r.net, ctx.school.currency)} note={`${formatUGX(r.moneyIn, ctx.school.currency)} in, ${formatUGX(r.moneyOut, ctx.school.currency)} out`} />
      </div>
      <ChartCard title="By class" sub="What is due, collected and still owed for this term's invoices.">
        <TableView head={["Class", "Invoices", "Due", "Collected", "Still owed", "Rate"]} rows={r.byClass.map((c) => [c.name, c.invoices, formatUGX(c.due, ctx.school.currency), formatUGX(c.collected, ctx.school.currency), formatUGX(c.outstanding, ctx.school.currency), c.rate == null ? "-" : `${c.rate}%`])} />
      </ChartCard>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Money in by method" sub="Fees that cleared during the term's dates."><BarList rows={r.byMethod.map((m) => ({ label: m.name, value: m.total, display: formatUGX(m.total, ctx.school.currency) }))} empty="No fees cleared in these dates." /></ChartCard>
        <ChartCard title="Money out by category" sub="Expenses during the term's dates."><BarList rows={r.byCategory.map((m) => ({ label: m.name, value: m.total, display: formatUGX(m.total, ctx.school.currency) }))} empty="No expenses recorded in these dates." /></ChartCard>
      </div>
      <ChartCard title="The last 12 months" sub="Fees cleared and expenses recorded each month.">
        <TableView head={["Month", "Money in", "Money out", "Net"]} rows={trend.map((t) => [monthLabel(t.month), formatUGX(t.moneyIn, ctx.school.currency), formatUGX(t.moneyOut, ctx.school.currency), formatUGX(t.moneyIn - t.moneyOut, ctx.school.currency)])} />
        <div className="mt-3"><BarList max={peak} rows={trend.map((t) => ({ label: monthLabel(t.month), value: t.moneyIn, display: `${formatUGX(t.moneyIn, ctx.school.currency)} in` }))} /></div>
      </ChartCard>
    </div>
  );
}
