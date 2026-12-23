import writeExcelFile from "write-excel-file/node";
import { valueLabel } from "@/lib/i18n-format";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";
import { getCtx } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { termsOf } from "@/lib/queries";
import { financeReport, monthlyTrend } from "@/lib/finance-report";

export const runtime = "nodejs";

type Cell = string | number | null;
const sheet = (name: string, rows: Cell[][]) => ({ sheet: name, data: rows.map((r, i) => r.map((v) => (v == null ? null : { value: v, ...(typeof v === "number" ? { format: "#,##0" } : {}), ...(i === 0 ? { fontWeight: "bold" as const } : {}) }))) });

/** The finance report for a term as Excel (C-EDU-041). Totals only, no names, so it isn't a personal-data download. */
export async function GET(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return new Response("Sign in first.", { status: 401 });
  if (!ctx.perms.has("fees.view")) return new Response("Not allowed.", { status: 403 });
  const termId = new URL(req.url).searchParams.get("term");
  const term = (await termsOf(ctx.school.id)).find((t) => t.id === termId);
  if (!term) return new Response("Choose a term.", { status: 400 });
  const { t } = await getT();
  const [r, trend] = await Promise.all([financeReport(ctx.school.id, term), monthlyTrend(ctx.school.id)]);
  const buf = await writeExcelFile([
    sheet(t("Summary"), [[t("Item"), "UGX"], [t("Billed"), r.billed], [t("Discounts"), r.discounts], [t("Due"), r.due], [t("Collected"), r.collected], [t("Still owed"), r.outstanding], [t("Collection rate %"), r.rate],
      [fill(t("Money in, %s to %s"), term.startsOn, term.endsOn), r.moneyIn], [t("Money out (expenses)"), r.moneyOut], [t("Net"), r.net]]),
    sheet(t("By class"), [[t("Class"), t("Invoices"), t("Due"), t("Collected"), t("Still owed"), t("Rate %")], ...r.byClass.map((c) => [c.name, c.invoices, c.due, c.collected, c.outstanding, c.rate])]),
    sheet(t("Money in by method"), [[t("Method"), "UGX"], ...r.byMethod.map((m) => [t(m.name), m.total])]),
    sheet(t("Money out by category"), [[t("Category"), "UGX"], ...r.byCategory.map((m) => [t(valueLabel(m.name)), m.total])]),
    sheet(t("Last 12 months"), [[t("Month"), t("Money in"), t("Money out"), t("Net")], ...trend.map((x) => [x.month, x.moneyIn, x.moneyOut, x.moneyIn - x.moneyOut])]),
  ]).toBuffer();
  await audit(ctx, "fees.report.export", "term", term.id, { term: `${term.name} ${term.year}` });
  const name = `finance-${term.name}-${term.year}`.toLowerCase().replace(/[^a-z0-9-]+/g, "-");
  return new Response(new Uint8Array(buf), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${name}.xlsx"`, "cache-control": "no-store" } });
}
