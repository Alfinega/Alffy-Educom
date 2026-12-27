/* Collects Content-Security-Policy violation reports while the full policy runs in report-only mode (R-EDU-073).
   Browsers POST here when something would have been blocked; we log one compact line so violations show in the
   runtime logs before the policy is switched to enforcing. It never blocks a page and never touches the database. */

export const dynamic = "force-dynamic";

/** A rough cap so a noisy or hostile client can't flood the logs: at most this many lines a minute per instance. */
let windowStart = 0;
let countThisWindow = 0;
const MAX_PER_MINUTE = 60;

export async function POST(req: Request) {
  try {
    const now = Date.now();
    if (now - windowStart > 60_000) { windowStart = now; countThisWindow = 0; }
    if (countThisWindow >= MAX_PER_MINUTE) return new Response(null, { status: 204 });
    countThisWindow++;

    const raw = await req.text();
    if (raw.length > 8_000) return new Response(null, { status: 204 });
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return new Response(null, { status: 204 }); }

    // Old format: { "csp-report": {...} }. New Reporting API: [{ "type":"csp-violation", "body": {...} }].
    const reports = Array.isArray(body) ? body : [body];
    for (const r of reports.slice(0, 5)) {
      const o = r as Record<string, unknown>;
      const rep = (o["csp-report"] ?? o["body"] ?? o) as Record<string, unknown>;
      const directive = rep["violated-directive"] ?? rep["effectiveDirective"] ?? rep["effective-directive"] ?? "unknown";
      const blocked = rep["blocked-uri"] ?? rep["blockedURL"] ?? rep["blocked-url"] ?? "";
      const docu = rep["document-uri"] ?? rep["documentURL"] ?? "";
      console.log(`[educom] ${JSON.stringify({ event: "csp_report", directive: String(directive).slice(0, 80), blocked: String(blocked).slice(0, 200), doc: String(docu).slice(0, 200) })}`);
    }
  } catch { /* a report must never break anything */ }
  return new Response(null, { status: 204 });
}
