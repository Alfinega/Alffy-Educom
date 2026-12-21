import { verifyAndApply } from "@/lib/payment-results";
import { z } from "zod";

const mtnHint = z.object({ externalId: z.string().regex(/^MTN-[0-9a-f-]{36}$/) });

/** MTN MoMo calls this (X-Callback-Url) when a request to pay finishes. The body is only a hint: MTN is asked for the status. */
export async function POST(req: Request) {
  let body: unknown;
  try { body = await req.json(); } catch { return Response.json({ error: "bad json" }, { status: 400 }); }
  const ref = mtnHint.safeParse(body).data?.externalId;
  if (!ref) return Response.json({ error: "unknown reference" }, { status: 400 });
  try {
    return Response.json({ ok: true, outcome: await verifyAndApply(ref) });
  } catch {
    return Response.json({ error: "could not check with MTN" }, { status: 502 }); // MTN retries; the daily job also reconciles
  }
}
