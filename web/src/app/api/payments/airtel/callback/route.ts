import { verifyAndApply } from "@/lib/payment-results";

/** Airtel Money calls this (callback URL set in Airtel's portal). The body is only a hint: Airtel is asked for the status. */
export async function POST(req: Request) {
  let body: { transaction?: { id?: unknown } } = {};
  try { body = await req.json(); } catch { return Response.json({ error: "bad json" }, { status: 400 }); }
  const id = body.transaction?.id;
  const ref = typeof id === "string" && /^AIR[0-9a-f]{20}$/.test(id) ? id : null;
  if (!ref) return Response.json({ error: "unknown reference" }, { status: 400 });
  try {
    return Response.json({ ok: true, outcome: await verifyAndApply(ref) });
  } catch {
    return Response.json({ error: "could not check with Airtel" }, { status: 502 });
  }
}
