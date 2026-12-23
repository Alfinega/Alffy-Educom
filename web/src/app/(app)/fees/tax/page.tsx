import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { todayUG } from "@/lib/queries";
import { formatUGX } from "@/lib/money";
import { whtForMonth, whtMonths } from "@/lib/tax";
import { isMonth, longMonth, whtSettings } from "@/lib/tax-rules";
import { getLoc, getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Withholding tax") };
}

/** Tax the school kept back from suppliers and owes URA, month by month (C-EDU-045). */
export default async function Tax({ searchParams }: PageProps<"/fees/tax">) {
  const { t } = await getT();
  const loc = await getLoc();
  const ctx = await requirePage("fees.view");
  const sp = await searchParams;
  const month = isMonth(sp.month) ? sp.month : todayUG().slice(0, 7);
  const st = ctx.school.settings.tax;
  const wht = whtSettings({ rate: st?.whtRate, threshold: st?.whtThreshold, tin: st?.tin });
  const [m, months] = await Promise.all([whtForMonth(ctx.school.id, month), whtMonths(ctx.school.id)]);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><Link href="/fees" className="text-sm text-stone-500">{t("← Fees")}</Link><h1 className="h1">{t("Withholding tax")}</h1>
          <p className="muted">{t("Tax kept back from what the school paid suppliers. The school pays it to URA itself and gives each supplier a certificate. Amounts in")}{" "}{ctx.school.currency}.</p></div>
        <div className="flex flex-wrap items-end gap-2">
          <form className="flex items-end gap-2"><div><label className="label" htmlFor="tx-m">{t("Month")}</label><input id="tx-m" type="month" name="month" defaultValue={month} className="input w-auto" /></div><button className="btn-secondary">{t("Show")}</button></form>
          <a className="btn-secondary" href={`/api/fees/tax?month=${month}`}>{t("Download (Excel)")}</a>
        </div>
      </div>
      {wht.rate > 0
        ? <p className="text-sm text-stone-600">{t("Set to")}{" "}{wht.rate}{t("% on payments of")}{" "}{formatUGX(wht.threshold, ctx.school.currency)}{" "}{t("or more")}{wht.tin ? `, school TIN ${wht.tin}` : t(", with no school TIN entered yet")}.{ctx.perms.has("settings.manage") && <> <Link className="text-brand-700 underline" href="/settings">{t("Change in Settings")}</Link></>}</p>
        : <p className="card text-sm">{t("Withholding tax is off for this school, so new expenses are recorded in full.")}{ctx.perms.has("settings.manage") ? <>{" "}{t("An administrator can switch it on in")}{" "}<Link className="text-brand-700 underline" href="/settings">{t("Settings")}</Link>.</> : t(" An administrator can switch it on in Settings.")}</p>}
      <section className="card space-y-3">
        <h2 className="h2">{longMonth(month, loc)}: {formatUGX(m.withheld, ctx.school.currency)}{" "}{t("owed to URA")}</h2>
        <div className="overflow-x-auto"><table className="table text-sm">
          <thead><tr><th>{t("Date")}</th><th>{t("Supplier")}</th><th>{t("What for")}</th><th className="text-right">{t("Bill")}</th><th className="text-right">{t("Rate")}</th><th className="text-right">{t("Withheld")}</th><th className="text-right">{t("Paid to supplier")}</th></tr></thead>
          <tbody>{m.rows.map((r) => (
            <tr key={r.id}><td className="whitespace-nowrap">{r.spentOn}</td><td>{r.paidTo}</td><td>{r.description}{r.reference ? <span className="text-stone-500"> · {r.reference}</span> : null}</td>
              <td className="text-right tabular-nums">{formatUGX(r.amount, ctx.school.currency)}</td><td className="text-right">{r.rate}%</td><td className="text-right tabular-nums">{formatUGX(r.withheld, ctx.school.currency)}</td><td className="text-right tabular-nums">{formatUGX(r.net, ctx.school.currency)}</td></tr>
          ))}
          {m.rows.length > 0 && <tr className="font-medium"><td colSpan={3}>{t("Total")}</td><td className="text-right tabular-nums">{formatUGX(m.gross, ctx.school.currency)}</td><td /><td className="text-right tabular-nums">{formatUGX(m.withheld, ctx.school.currency)}</td><td className="text-right tabular-nums">{formatUGX(m.gross - m.withheld, ctx.school.currency)}</td></tr>}
          {!m.rows.length && <tr><td colSpan={7} className="py-6 text-center text-stone-500">{t("No tax was withheld this month.")}</td></tr>}</tbody>
        </table></div>
      </section>
      {months.length > 0 && <section className="card space-y-2">
        <h2 className="h2">{t("Recent months")}</h2>
        <table className="table text-sm"><thead><tr><th>{t("Month")}</th><th className="text-right">{t("Payments")}</th><th className="text-right">{t("Bills")}</th><th className="text-right">{t("Withheld")}</th></tr></thead>
          <tbody>{months.map((r) => <tr key={r.month}><td><Link className="text-brand-700 underline" href={`/fees/tax?month=${r.month}`}>{longMonth(r.month, loc)}</Link></td><td className="text-right">{r.count}</td><td className="text-right tabular-nums">{formatUGX(r.gross, ctx.school.currency)}</td><td className="text-right tabular-nums">{formatUGX(r.tax, ctx.school.currency)}</td></tr>)}</tbody></table>
      </section>}
    </div>
  );
}
