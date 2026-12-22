import { getCtx } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { parseAuditFilter } from "@/lib/audit-filter";
import { searchAudit } from "@/lib/audit-search";
import { exportCapRefusal } from "@/lib/export-guard";
import { toCsv } from "@/lib/csv";

const MAX_ROWS = 10_000;

/** The audit log entries that match the page's filter, as CSV (C-EDU-037). Same people as the page. At most 10,000 rows. */
export async function GET(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return new Response("Sign in first.", { status: 401 });
  if (!ctx.perms.has("audit.view")) return new Response("Not allowed.", { status: 403 });
  const f = { ...parseAuditFilter(Object.fromEntries(new URL(req.url).searchParams)), page: 1 };
  const capped = await exportCapRefusal(ctx, "audit.export");
  if (capped) return capped;
  const { rows, total } = await searchAudit(ctx.school.id, f, MAX_ROWS);
  const csv = toCsv([
    ["When (Kampala)", "Who", "Email", "Action", "Record type", "Record id", "Details", "IP"],
    ...rows.map(({ a, name, email }) => [
      a.createdAt.toLocaleString("sv-SE", { timeZone: "Africa/Kampala" }), a.userId ? name ?? "Removed user" : "System", email ?? "", a.action, a.entity, a.entityId ?? "", JSON.stringify(a.meta), a.ip ?? "",
    ]),
  ]);
  await audit(ctx, "audit.export", "school", ctx.school.id, { rows: rows.length, total, filter: { user: f.user, action: f.action, entity: f.entity, q: f.q, from: f.from?.toISOString(), to: f.to?.toISOString() } });
  const day = new Date().toLocaleDateString("sv-SE", { timeZone: "Africa/Kampala" });
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="audit-log-${day}.csv"`, "cache-control": "no-store" } });
}
