import writeExcelFile from "write-excel-file/node";
import { getCtx } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { exportCapRefusal, recordCapRefusal } from "@/lib/export-guard";
import { schoolExport } from "@/lib/school-export";
import { safeCell } from "@/lib/csv";

export const runtime = "nodejs";

/** The whole school's records as one Excel workbook (C-EDU-040). School admins only; counted and logged like every personal-data download. */
export async function GET() {
  const ctx = await getCtx();
  if (!ctx) return new Response("Sign in first.", { status: 401 });
  const admin = ctx.memberships.some((m) => m.schoolId === ctx.school.id && m.role === "institution_admin");
  if (!ctx.perms.has("settings.manage") || !(admin || ctx.user.systemRole)) return new Response("Only the school's admins can download all of its records.", { status: 403 });
  const capped = await exportCapRefusal(ctx, "school.export");
  if (capped) return capped;
  const x = await schoolExport(ctx.school);
  const tooMany = await recordCapRefusal(ctx, "school.export", x.people);
  if (tooMany) return new Response(`${tooMany} A whole-school copy counts every learner, guardian and staff member (${x.people}). Raise "Personal records out per person per hour" in Data protection for a moment if you need the full copy.`, { status: 429 });
  const buf = await writeExcelFile(x.sheets.map((sh) => ({
    sheet: sh.name,
    data: sh.rows.map((r, i) => r.map((v) => (v == null ? null : { value: typeof v === "string" ? safeCell(v) : v, ...(i === 0 ? { fontWeight: "bold" as const } : {}) }))),
  }))).toBuffer();
  await audit(ctx, "school.export", "school", ctx.school.id, { sheets: x.sheets.map((sh) => `${sh.name}:${Math.max(0, sh.rows.length - 1)}`), people: x.people });
  const day = new Date().toLocaleDateString("sv-SE", { timeZone: "Africa/Kampala" });
  return new Response(new Uint8Array(buf), {
    headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${ctx.school.code.toLowerCase()}-records-${day}.xlsx"`, "cache-control": "no-store" },
  });
}
