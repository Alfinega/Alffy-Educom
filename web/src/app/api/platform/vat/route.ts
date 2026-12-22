import writeExcelFile from "write-excel-file/node";
import { getCtx } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { vatOf } from "@/lib/billing";
import { isSystemStaff } from "@/lib/chain-rules";
import { platformVatForMonth } from "@/lib/tax";
import { isMonth, longMonth } from "@/lib/tax-rules";
import { safeCell } from "@/lib/csv";

export const runtime = "nodejs";
type Cell = string | number | null;

/** EDUCOM's invoices to schools issued in one month, with their VAT, for EDUCOM's VAT return (C-EDU-045). EDUCOM staff only. */
export async function GET(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return new Response("Sign in first.", { status: 401 });
  if (!isSystemStaff(ctx.user.systemRole)) return new Response("Not allowed.", { status: 403 });
  const month = new URL(req.url).searchParams.get("month");
  if (!isMonth(month)) return new Response("Choose a month.", { status: 400 });
  const [rows, vat] = await Promise.all([platformVatForMonth(month), vatOf()]);
  const sum = (k: "subtotal" | "vat" | "total") => rows.reduce((a, r) => a + Number((k === "subtotal" ? r.subtotal ?? r.total : r[k]) ?? 0), 0);
  const data: Cell[][] = [
    [`EDUCOM invoices to schools, ${longMonth(month)}`], [vat.tin ? `EDUCOM TIN ${vat.tin}` : "EDUCOM TIN not entered"], [],
    ["Invoice", "Issued", "School", "School TIN", "Before VAT (UGX)", "VAT %", "VAT (UGX)", "Total (UGX)", "Status"],
    ...rows.map((r) => [r.number, r.issued, r.school, r.tin, r.subtotal ?? r.total, Number(r.rate), r.vat, r.total, r.status]),
    ["Total", null, null, null, sum("subtotal"), null, sum("vat"), sum("total"), null],
  ];
  const head = 3, last = data.length - 1;
  const buf = await writeExcelFile(data.map((r, i) => r.map((v, c) => (v == null ? null : {
    value: typeof v === "string" ? safeCell(v) : v,
    ...(typeof v === "number" ? { format: c === 5 ? "0.00" : "#,##0" } : {}),
    ...(i === head || i === last || i === 0 ? { fontWeight: "bold" as const } : {}),
  })))).toBuffer();
  await audit(ctx, "billing.vat.export", "platform", null, { month, invoices: rows.length });
  return new Response(new Uint8Array(buf), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="educom-vat-${month}.xlsx"`, "cache-control": "no-store" } });
}
