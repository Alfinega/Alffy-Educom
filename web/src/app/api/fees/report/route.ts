import writeExcelFile from "write-excel-file/node";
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
  const [r, trend] = await Promise.all([financeReport(ctx.school.id, term), monthlyTrend(ctx.school.id)]);
  const buf = await writeExcelFile([
    sheet("Summary", [["Item", "UGX"], ["Billed", r.billed], ["Discounts", r.discounts], ["Due", r.due], ["Collected", r.collected], ["Still owed", r.outstanding], ["Collection rate %", r.rate],
      [`Money in, ${term.startsOn} to ${term.endsOn}`, r.moneyIn], ["Money out (expenses)", r.moneyOut], ["Net", r.net]]),
    sheet("By class", [["Class", "Invoices", "Due", "Collected", "Still owed", "Rate %"], ...r.byClass.map((c) => [c.name, c.invoices, c.due, c.collected, c.outstanding, c.rate])]),
    sheet("Money in by method", [["Method", "UGX"], ...r.byMethod.map((m) => [m.name, m.total])]),
    sheet("Money out by category", [["Category", "UGX"], ...r.byCategory.map((m) => [m.name, m.total])]),
    sheet("Last 12 months", [["Month", "Money in", "Money out", "Net"], ...trend.map((t) => [t.month, t.moneyIn, t.moneyOut, t.moneyIn - t.moneyOut])]),
  ]).toBuffer();
  await audit(ctx, "fees.report.export", "term", term.id, { term: `${term.name} ${term.year}` });
  const name = `finance-${term.name}-${term.year}`.toLowerCase().replace(/[^a-z0-9-]+/g, "-");
  return new Response(new Uint8Array(buf), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${name}.xlsx"`, "cache-control": "no-store" } });
}
