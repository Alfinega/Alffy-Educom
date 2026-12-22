import writeExcelFile from "write-excel-file/node";
import { getCtx } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { whtForMonth } from "@/lib/tax";
import { isMonth, longMonth } from "@/lib/tax-rules";
import { safeCell } from "@/lib/csv";

export const runtime = "nodejs";
type Cell = string | number | null;

/** One month's withholding tax as Excel, for the school's return to URA (C-EDU-045). */
export async function GET(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return new Response("Sign in first.", { status: 401 });
  if (!ctx.perms.has("fees.view")) return new Response("Not allowed.", { status: 403 });
  const month = new URL(req.url).searchParams.get("month");
  if (!isMonth(month)) return new Response("Choose a month.", { status: 400 });
  const m = await whtForMonth(ctx.school.id, month);
  const tin = ctx.school.settings.tax?.tin || "";
  const rows: Cell[][] = [
    [`${ctx.school.name}, withholding tax, ${longMonth(month)}`], [tin ? `School TIN ${tin}` : "School TIN not entered"], [],
    ["Date", "Supplier", "What for", "Reference", "Bill (UGX)", "Rate %", "Withheld (UGX)", "Paid to supplier (UGX)"],
    ...m.rows.map((r) => [r.spentOn, r.paidTo, r.description, r.reference, r.amount, r.rate, r.withheld, r.net]),
    ["Total", null, null, null, m.gross, null, m.withheld, m.gross - m.withheld],
  ];
  const head = 3, last = rows.length - 1;
  const buf = await writeExcelFile(rows.map((r, i) => r.map((v, c) => (v == null ? null : {
    value: typeof v === "string" ? safeCell(v) : v,
    ...(typeof v === "number" ? { format: c === 5 ? "0.00" : "#,##0" } : {}),
    ...(i === head || i === last || i === 0 ? { fontWeight: "bold" as const } : {}),
  })))).toBuffer();
  await audit(ctx, "fees.tax.export", "school", ctx.school.id, { month, rows: m.rows.length, withheld: m.withheld });
  return new Response(new Uint8Array(buf), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="withholding-tax-${month}.xlsx"`, "cache-control": "no-store" } });
}
