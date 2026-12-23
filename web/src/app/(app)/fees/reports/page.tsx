import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { currentTerm, termsOf } from "@/lib/queries";
import { formatUGX } from "@/lib/money";
import { financeReport, monthlyTrend } from "@/lib/finance-report";
import { monthLabel } from "@/lib/finance-rules";
import { BarList, ChartCard, StatTile, TableView } from "@/components/charts";
import { getT } from "@/lib/i18n";
import { fill } from "@/lib/i18n-dict";
import { dateLocale } from "@/lib/i18n-format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Finance reports") };
}

/** Fees billed and collected for a term, money in and out during it, and the last 12 months (C-EDU-041). */
export default async function FinanceReports({ searchParams }: PageProps<"/fees/reports">) {
  const { t, locale } = await getT();
  const loc = dateLocale(locale);
  const ctx = await requirePage("fees.view");
  const sp = await searchParams;
  const [terms, cur] = await Promise.all([termsOf(ctx.school.id), currentTerm(ctx.school.id)]);
  const term = terms.find((t) => t.id === sp.term) ?? cur ?? terms[0];
  if (!term) return <div className="card muted">{t("Add an academic year and terms first.")}</div>;
  const [r, trend] = await Promise.all([financeReport(ctx.school.id, term), monthlyTrend(ctx.school.id)]);
  const peak = Math.max(1, ...trend.flatMap((t) => [t.moneyIn, t.moneyOut]));
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><Link href="/fees" className="text-sm text-stone-500">{t("← Fees")}</Link><h1 className="h1">{t("Finance reports")}</h1>
          <p className="muted">{t("Amounts in")}{" "}{ctx.school.currency}{t(". Collected means payments that have cleared.")}</p></div>
        <div className="flex gap-2">
          <form className="flex gap-2"><select name="term" defaultValue={term.id} className="input w-auto">{terms.map((t) => <option key={t.id} value={t.id}>{t.name} {t.year}</option>)}</select><button className="btn-secondary">{t("Show")}</button></form>
          <a className="btn-secondary" href={`/api/fees/report?term=${term.id}`}>{t("Download (Excel)")}</a>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        <StatTile label={t("Due this term")} value={formatUGX(r.due, ctx.school.currency)} note={fill(t("%s invoices, %s in discounts"), r.invoices, formatUGX(r.discounts, ctx.school.currency))} />
        <StatTile label={t("Collected")} value={formatUGX(r.collected, ctx.school.currency)} note={r.rate == null ? t("Nothing due") : fill(t("%s% of what is due"), r.rate)} />
        <StatTile label={t("Still owed")} value={formatUGX(r.outstanding, ctx.school.currency)} />
        <StatTile label={fill(t("Net, %s to %s"), term.startsOn, term.endsOn)} value={formatUGX(r.net, ctx.school.currency)} note={fill(t("%s in, %s out"), formatUGX(r.moneyIn, ctx.school.currency), formatUGX(r.moneyOut, ctx.school.currency))} />
      </div>
      <ChartCard title={t("By class")} sub={t("What is due, collected and still owed for this term's invoices.")}>
        <TableView head={[t("Class"), t("Invoices"), t("Due"), t("Collected"), t("Still owed"), t("Rate")]} rows={r.byClass.map((c) => [c.name, c.invoices, formatUGX(c.due, ctx.school.currency), formatUGX(c.collected, ctx.school.currency), formatUGX(c.outstanding, ctx.school.currency), c.rate == null ? "-" : `${c.rate}%`])} />
      </ChartCard>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title={t("Money in by method")} sub={t("Fees that cleared during the term's dates.")}><BarList rows={r.byMethod.map((m) => ({ label: m.name, value: m.total, display: formatUGX(m.total, ctx.school.currency) }))} empty={t("No fees cleared in these dates.")} /></ChartCard>
        <ChartCard title={t("Money out by category")} sub={t("Expenses during the term's dates.")}><BarList rows={r.byCategory.map((m) => ({ label: m.name, value: m.total, display: formatUGX(m.total, ctx.school.currency) }))} empty={t("No expenses recorded in these dates.")} /></ChartCard>
      </div>
      <ChartCard title={t("The last 12 months")} sub={t("Fees cleared and expenses recorded each month.")}>
        <TableView head={[t("Month"), t("Money in"), t("Money out"), t("Net")]} rows={trend.map((m) => [monthLabel(m.month, loc), formatUGX(m.moneyIn, ctx.school.currency), formatUGX(m.moneyOut, ctx.school.currency), formatUGX(m.moneyIn - m.moneyOut, ctx.school.currency)])} />
        <div className="mt-3"><BarList max={peak} rows={trend.map((m) => ({ label: monthLabel(m.month, loc), value: m.moneyIn, display: fill(t("%s in"), formatUGX(m.moneyIn, ctx.school.currency)) }))} /></div>
      </ChartCard>
    </div>
  );
}
