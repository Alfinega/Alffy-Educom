import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { currentTerm, todayUG } from "@/lib/queries";
import { formatUGX } from "@/lib/money";
import { debtors, incomeStatement } from "@/lib/statements";
import { AGE_BUCKETS } from "@/lib/statement-rules";
import { ChartCard, StatTile, TableView } from "@/components/charts";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Financial statements") };
}
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Income and expenditure for a period, and what families still owe by how late it is (C-EDU-044). */
export default async function Statements({ searchParams }: PageProps<"/fees/statements">) {
  const { t } = await getT();
  const ctx = await requirePage("fees.view");
  const sp = await searchParams;
  const today = todayUG();
  const term = await currentTerm(ctx.school.id);
  const from = typeof sp.from === "string" && DAY.test(sp.from) ? sp.from : term?.startsOn ?? `${today.slice(0, 4)}-01-01`;
  const to = typeof sp.to === "string" && DAY.test(sp.to) && sp.to >= from ? sp.to : today;
  const [inc, debt] = await Promise.all([incomeStatement(ctx.school.id, from, to), debtors(ctx.school.id, today)]);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><Link href="/fees" className="text-sm text-stone-500">{t("← Fees")}</Link><h1 className="h1">{t("Financial statements")}</h1>
          <p className="muted">{t("Amounts in")}{" "}{ctx.school.currency}{t(", counted when money actually came in or went out.")}</p></div>
        <div className="flex flex-wrap gap-2">
          <form className="flex flex-wrap items-end gap-2">
            <div><label className="label" htmlFor="st-from">{t("From")}</label><input id="st-from" type="date" name="from" defaultValue={from} className="input w-auto" /></div>
            <div><label className="label" htmlFor="st-to">{t("To")}</label><input id="st-to" type="date" name="to" defaultValue={to} className="input w-auto" /></div>
            <button className="btn-secondary">{t("Show")}</button>
          </form>
          <a className="btn-secondary self-end" href={`/api/fees/statements?from=${from}&to=${to}`}>{t("Download (Excel)")}</a>
        </div>
      </div>
      <ChartCard title={fill(t("Income and expenditure, %s to %s"), from, to)}>
        <table className="table text-sm"><tbody>
          <tr><td>{t("Fees received")}</td><td className="text-right tabular-nums">{formatUGX(inc.feesIn, ctx.school.currency)}</td></tr>
          <tr><td>{t("Less refunds paid")}</td><td className="text-right tabular-nums">({formatUGX(inc.refunded, ctx.school.currency)})</td></tr>
          <tr className="font-medium"><td>{t("Income")}</td><td className="text-right tabular-nums">{formatUGX(inc.income, ctx.school.currency)}</td></tr>
          {inc.byCategory.map((c) => <tr key={c.name}><td className="pl-6">{c.name}</td><td className="text-right tabular-nums">({formatUGX(c.total, ctx.school.currency)})</td></tr>)}
          <tr className="font-medium"><td>{t("Expenditure")}</td><td className="text-right tabular-nums">({formatUGX(inc.expenditure, ctx.school.currency)})</td></tr>
          <tr className="font-semibold"><td>{inc.surplus >= 0 ? t("Surplus") : t("Deficit")}</td><td className="text-right tabular-nums">{formatUGX(Math.abs(inc.surplus), ctx.school.currency)}</td></tr>
        </tbody></table>
      </ChartCard>
      <div className="grid gap-3 sm:grid-cols-5">{AGE_BUCKETS.map((b) => <StatTile key={b} label={b} value={formatUGX(debt.total[b], ctx.school.currency)} />)}</div>
      <ChartCard title={t("Still owed by class")} sub={fill(t("%s in all, as of %s. Monthly parts count from each part's own date."), formatUGX(debt.sum, ctx.school.currency), today)}>
        <TableView head={[t("Class"), ...AGE_BUCKETS.map((b) => t(b))]} rows={debt.byClass.map((c) => [c.name, ...AGE_BUCKETS.map((b) => formatUGX(c.buckets[b] ?? 0, ctx.school.currency))])} />
      </ChartCard>
      <ChartCard title={t("Families who owe")} sub={t("Oldest debt first.")}>
        <TableView head={[t("Learner"), t("Student no"), t("Class"), t("Owed"), t("Oldest due"), t("Terms")]} rows={debt.people.slice(0, 100).map((p) => [p.name, p.studentNo, p.cls, formatUGX(p.owed, ctx.school.currency), p.oldest, p.terms.join(", ")])} />
      </ChartCard>
    </div>
  );
}
