import writeExcelFile from "write-excel-file/node";
import { getCtx } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { competitionView } from "@/lib/competitions";
import { STATUS_LABEL } from "@/lib/competition-rules";
import { exportCapRefusal, recordCapRefusal } from "@/lib/export-guard";
import { safeCell } from "@/lib/csv";

/** A competition's team as an Excel file for the organiser (C-EDU-113). Only for whoever runs it; counted like every personal-data download. */
export async function GET(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return new Response("Sign in first.", { status: 401 });
  const c = await competitionView(ctx, new URL(req.url).searchParams.get("id") ?? "").catch(() => null);
  if (!c) return new Response("Not found.", { status: 404 });
  if (!c.manage) return new Response("Not allowed.", { status: 403 });
  const capped = await exportCapRefusal(ctx, "competition.export");
  if (capped) return capped;
  const tooMany = await recordCapRefusal(ctx, "competition.export", c.entries.length);
  if (tooMany) return new Response(tooMany, { status: 429 });
  const rows = [["Learner", "Class", "Category", "Stage reached", "Status", "Result", ...(c.fee ? ["Fee received"] : [])],
    ...c.entries.map((e) => [e.name, e.className, e.category, c.stages[e.stage].name, STATUS_LABEL[e.status], e.result, ...(c.fee ? [e.feeReceived ? "Yes" : "No"] : [])])];
  const buf = await writeExcelFile([{ sheet: "Team", data: rows.map((r, i) => r.map((v) => (v ? { value: safeCell(v), ...(i === 0 ? { fontWeight: "bold" as const } : {}) } : null))) }]).toBuffer();
  await audit(ctx, "competition.export", "competition", c.id, { learners: c.entries.length });
  const name = c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "competition";
  return new Response(new Uint8Array(buf), {
    headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${name}-team.xlsx"`, "cache-control": "no-store" },
  });
}
