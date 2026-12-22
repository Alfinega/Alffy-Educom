import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { getCtx } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { exportCapRefusal, recordCapRefusal } from "@/lib/export-guard";
import { z } from "zod";

/** Payment file for an approved payroll: one row per staff member paid by the chosen method. */
export async function GET(req: Request, { params }: RouteContext<"/api/payroll/[runId]">) {
  const ctx = await getCtx();
  if (!ctx || !(ctx.perms.has("payroll.manage") || ctx.perms.has("payroll.approve"))) return new Response("Forbidden", { status: 403 });
  const id = z.uuid().safeParse((await params).runId);
  if (!id.success) return new Response("Payroll not found", { status: 404 });
  const runId = id.data;
  const type = z.enum(["bank", "mobile_money"]).catch("bank").parse(new URL(req.url).searchParams.get("type"));
  const run = await db.query.payrollRuns.findFirst({ where: and(eq(s.payrollRuns.id, runId), eq(s.payrollRuns.schoolId, ctx.school.id)) });
  if (!run || !["approved", "paid"].includes(run.status)) return new Response("Payroll not approved", { status: 409 });
  const capped = await exportCapRefusal(ctx, "payroll.export");
  if (capped) return capped;
  const slips = await db.select().from(s.payslips).where(and(eq(s.payslips.runId, runId), eq(s.payslips.payMethod, type)));
  const tooMany = await recordCapRefusal(ctx, "payroll.export", slips.length);
  if (tooMany) return new Response(tooMany, { status: 429 });
  const esc = (v: string | number | null) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const head = type === "bank" ? ["Name", "Bank and account", "Amount (UGX)", "Reference"] : ["Name", "Mobile number", "Amount (UGX)", "Reference"];
  const csv = [head, ...slips.map((x) => [x.name, x.payTo, x.net, `SALARY ${run.month}`])].map((r) => r.map(esc).join(",")).join("\r\n");
  await audit(ctx, "payroll.export", "payroll", runId, { type, rows: slips.length });
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="payroll-${run.month}-${type}.csv"` } });
}
