import { fill } from "@/lib/i18n-dict";
import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, gte, lt } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { campusesOf, todayUG } from "@/lib/queries";
import { formatUGX } from "@/lib/money";
import { EXPENSE_CATEGORIES, groupTotals, monthLabel } from "@/lib/finance-rules";
import { ExpenseForm, VoidExpense } from "./forms";
import { whtSettings } from "@/lib/tax-rules";
import { getLoc, getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Expenses") };
}
const METHOD: Record<string, string> = { mtn_momo: "MTN MoMo", airtel_money: "Airtel Money", card: "Card", bank: "Bank", cash: "Cash" };

/** What the school spent, by month (C-EDU-041). */
export default async function Expenses({ searchParams }: PageProps<"/fees/expenses">) {
  const { t } = await getT();
  const loc = await getLoc();
  const ctx = await requirePage("fees.view", "fees.manage");
  const sp = await searchParams;
  const today = todayUG();
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : today.slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  const [rows, campuses] = await Promise.all([
    db.select({ e: s.expenses, by: s.users.name }).from(s.expenses).leftJoin(s.users, eq(s.users.id, s.expenses.recordedBy))
      .where(and(eq(s.expenses.schoolId, ctx.school.id), gte(s.expenses.spentOn, `${month}-01`), lt(s.expenses.spentOn, `${next}-01`))).orderBy(desc(s.expenses.spentOn), desc(s.expenses.createdAt)),
    campusesOf(ctx.school.id),
  ]);
  const live = rows.filter((r) => !r.e.voidedAt);
  const total = live.reduce((a, r) => a + r.e.amount, 0);
  const manage = ctx.perms.has("fees.manage");
  const wht = whtSettings({ rate: ctx.school.settings.tax?.whtRate, threshold: ctx.school.settings.tax?.whtThreshold });
  const withheld = live.reduce((a, r) => a + r.e.whtAmount, 0);
  return (
    <div className="space-y-6">
      <div><Link href="/fees" className="text-sm text-stone-500">{t("← Fees")}</Link>
        <h1 className="h1">{t("Expenses")}</h1><p className="muted">{t("Money the school spent. A wrong entry is voided with a reason, never deleted.")}</p></div>
      {manage && <ExpenseForm cur={ctx.school.currency} taxBody={ctx.school.country === "UG" ? "URA" : t("the tax authority")} categories={EXPENSE_CATEGORIES} campuses={campuses.map((c) => ({ id: c.id, name: c.name }))} today={today} wht={wht.rate > 0 ? { rate: wht.rate, threshold: wht.threshold } : null} />}
      <div className="flex items-center justify-between">
        <Link className="btn-secondary btn-sm" href={`/fees/expenses?month=${prev}`}>{t("Earlier")}</Link>
        <p className="font-medium">{monthLabel(month, loc)}: {fill(t("%s spent"), formatUGX(total, ctx.school.currency))}</p>
        {next <= today.slice(0, 7) ? <Link className="btn-secondary btn-sm" href={`/fees/expenses?month=${next}`}>{t("Later")}</Link> : <span />}
      </div>
      {withheld > 0 && <p className="text-sm text-stone-600">{formatUGX(withheld, ctx.school.currency)}{" "}{t("withheld for URA this month.")}{" "}<Link className="text-brand-700 underline" href={`/fees/tax?month=${month}`}>{t("See withholding tax")}</Link></p>}
      {live.length > 0 && <p className="text-sm text-stone-600">{groupTotals(live, (r) => r.e.category, (r) => r.e.amount).map((g) => `${g.name} ${formatUGX(g.total, ctx.school.currency)}`).join(" · ")}</p>}
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>{t("Date")}</th><th>{t("Category")}</th><th>{t("What for")}</th><th>{t("Paid to")}</th><th>{t("How")}</th><th className="text-right">{t("Amount")}</th><th /></tr></thead>
          <tbody>{rows.map(({ e, by }) => (
            <tr key={e.id} className={e.voidedAt ? "text-stone-400 line-through" : ""}>
              <td className="whitespace-nowrap text-sm">{e.spentOn}</td><td className="text-sm">{e.category}</td>
              <td className="text-sm">{e.description}{e.reference ? <span className="text-stone-500"> · {e.reference}</span> : null}<div className="text-xs text-stone-400 no-underline">by {by ?? "someone removed"}{e.voidedAt ? `, voided: ${e.voidReason}` : ""}</div></td>
              <td className="text-sm">{e.paidTo}</td><td className="text-sm">{METHOD[e.method] ?? e.method}</td>
              <td className="text-right tabular-nums">{formatUGX(e.amount, ctx.school.currency)}{e.whtAmount > 0 && <div className="text-xs text-stone-500">{formatUGX(e.whtAmount, ctx.school.currency)} withheld</div>}{e.whtExempt && <div className="text-xs text-stone-500">{t("Exempt")}</div>}</td>
              <td>{manage && !e.voidedAt && <VoidExpense id={e.id} />}</td>
            </tr>
          ))}{!rows.length && <tr><td colSpan={7} className="py-8 text-center text-stone-500">{t("Nothing recorded this month.")}</td></tr>}</tbody>
        </table>
      </div>
    </div>
  );
}
