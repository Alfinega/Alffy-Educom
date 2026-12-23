import writeExcelFile from "write-excel-file/node";
import { valueLabel } from "@/lib/i18n-format";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";
import { getCtx } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { exportCapRefusal } from "@/lib/export-guard";
import { todayUG } from "@/lib/queries";
import { debtors, incomeStatement } from "@/lib/statements";
import { AGE_BUCKETS } from "@/lib/statement-rules";
import { safeCell } from "@/lib/csv";

export const runtime = "nodejs";
type Cell = string | number | null;
const sheet = (name: string, rows: Cell[][]) => ({ sheet: name, data: rows.map((r, i) => r.map((v) => (v == null ? null : { value: typeof v === "string" ? safeCell(v) : v, ...(typeof v === "number" ? { format: "#,##0" } : {}), ...(i === 0 ? { fontWeight: "bold" as const } : {}) }))) });

/** Income statement and debtors as Excel (C-EDU-044). The debtors sheet names families, so it counts as a personal-data download. */
export async function GET(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return new Response("Sign in first.", { status: 401 });
  if (!ctx.perms.has("fees.view")) return new Response("Not allowed.", { status: 403 });
  const q = new URL(req.url).searchParams;
  const from = q.get("from") ?? "", to = q.get("to") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) return new Response("Choose a from and a to date.", { status: 400 });
  const capped = await exportCapRefusal(ctx, "fees.statements");
  if (capped) return capped;
  const { t } = await getT();
  const today = todayUG();
  const [inc, debt] = await Promise.all([incomeStatement(ctx.school.id, from, to), debtors(ctx.school.id, today)]);
  const buf = await writeExcelFile([
    sheet(t("Income and expenditure"), [[fill(t("%s to %s"), from, to), "UGX"], [t("Fees received"), inc.feesIn], [t("Less refunds paid"), -inc.refunded], [t("Income"), inc.income], ...inc.byCategory.map((c) => [t(valueLabel(c.name)), -c.total]), [t("Expenditure"), -inc.expenditure], [inc.surplus >= 0 ? t("Surplus") : t("Deficit"), inc.surplus]]),
    sheet(t("Owed by class"), [[t("Class"), ...AGE_BUCKETS.map((b) => t(b))], ...debt.byClass.map((c) => [c.name, ...AGE_BUCKETS.map((b) => c.buckets[b] ?? 0)])]),
    sheet(t("Families who owe"), [[t("Learner"), t("Student no"), t("Class"), t("Owed"), t("Oldest due"), t("Terms")], ...debt.people.map((p) => [p.name, p.studentNo, p.cls, p.owed, p.oldest, p.terms.join(", ")])]),
  ]).toBuffer();
  await audit(ctx, "fees.statements", "school", ctx.school.id, { from, to, debtors: debt.people.length });
  return new Response(new Uint8Array(buf), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="statements-${from}-to-${to}.xlsx"`, "cache-control": "no-store" } });
}
