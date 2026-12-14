import { z } from "zod";
import { getCtx } from "@/lib/auth";
import { logError, safePath } from "@/lib/error-log";

/** Error reports from error screens: caught in the browser, or sent by the person with "Report this problem". */

const Report = z.object({
  kind: z.enum(["boundary", "report", "not_found"]),
  digest: z.string().max(64).regex(/^[\w-]+$/).optional(),
  message: z.string().max(300).optional(),
  note: z.string().max(500).optional(),
  path: z.string().max(500).optional(),
});

// Best effort per instance: enough to stop one page in a loop from flooding the log.
const seen = new Map<string, { n: number; until: number }>();
function tooMany(key: string) {
  const now = Date.now();
  const hit = seen.get(key);
  if (!hit || hit.until < now) { seen.set(key, { n: 1, until: now + 60_000 }); if (seen.size > 5000) seen.clear(); return false; }
  return ++hit.n > 20;
}

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (tooMany(ip)) return Response.json({ error: { code: "resource_exhausted", message: "Too many reports. Try again in a minute." } }, { status: 429, headers: { "retry-after": "60" } });
  const text = await req.text().catch(() => "");
  if (text.length > 4000) return Response.json({ error: { code: "invalid_argument", message: "Report too long." } }, { status: 413 });
  let body: unknown;
  try { body = JSON.parse(text); } catch { body = null; }
  const parsed = Report.safeParse(body);
  if (!parsed.success) return Response.json({ error: { code: "invalid_argument", message: "Not a valid report." } }, { status: 400 });
  const ctx = await getCtx().catch(() => null);
  const r = parsed.data;
  logError(r.kind === "report" ? "problem_report" : "client_error", {
    digest: r.digest,
    message: r.message,
    note: r.note,
    path: safePath(r.path),
    user: ctx?.user.id,
    school: ctx?.school.id,
    app: req.headers.get("cookie")?.includes("educom_app=1") ? true : undefined,
  });
  return new Response(null, { status: 204 });
}
