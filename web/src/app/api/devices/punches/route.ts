import { receivePunches } from "@/lib/attendance-devices";

/** Attendance devices (C-EDU-092) send punches here: POST with "Authorization: Bearer edd_…" and
    { "punches": [{ "code": "ADM/2023/0010", "at": "2026-12-22T07:58:00+03:00", "direction": "in" }] }.
    Fingerprints never come here; only the person's number as set on the device. */
export async function POST(req: Request) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  let body: { punches?: unknown };
  try { body = await req.json(); } catch { return Response.json({ error: "bad json" }, { status: 400 }); }
  const r = await receivePunches(token, body?.punches as never);
  if (r.status !== 200) return Response.json({ error: r.error }, { status: r.status });
  return Response.json({ device: r.device, received: r.received, marked: r.marked, results: r.results });
}
