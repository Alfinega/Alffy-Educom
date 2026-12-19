import { verifyAndApply } from "@/lib/payment-results";

/** MTN MoMo calls this (X-Callback-Url) when a request to pay finishes. The body is only a hint: MTN is asked for the status. */
export async function POST(req: Request) {
  let body: { externalId?: unknown } = {};
  try { body = await req.json(); } catch { return Response.json({ error: "bad json" }, { status: 400 }); }
  const ref = typeof body.externalId === "string" && /^MTN-[0-9a-f-]{36}$/.test(body.externalId) ? body.externalId : null;
  if (!ref) return Response.json({ error: "unknown reference" }, { status: 400 });
  try {
    return Response.json({ ok: true, outcome: await verifyAndApply(ref) });
  } catch {
    return Response.json({ error: "could not check with MTN" }, { status: 502 }); // MTN retries; the daily job also reconciles
  }
}
