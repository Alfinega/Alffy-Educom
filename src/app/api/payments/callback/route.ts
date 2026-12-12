import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { paymentCallbackSchema } from "@/lib/validation";
import { clearPayment, failPayment } from "@/lib/fees";
import { clearTopup } from "@/lib/wallet";

/**
 * Provider callback. Body is the normalised shape from the provider adapter; the request must carry
 * x-educom-signature = hex HMAC-SHA256 of the raw body with PAYMENTS_WEBHOOK_SECRET. Idempotent.
 */
export async function POST(req: Request) {
  const secret = process.env.PAYMENTS_WEBHOOK_SECRET;
  if (!secret) return Response.json({ error: "not configured" }, { status: 503 });
  const raw = await req.text();
  const sig = Buffer.from(req.headers.get("x-educom-signature") ?? "", "hex");
  const expected = createHmac("sha256", secret).update(raw).digest();
  if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) return Response.json({ error: "bad signature" }, { status: 401 });

  let body: unknown;
  try { body = JSON.parse(raw); } catch { return Response.json({ error: "bad json" }, { status: 400 }); }
  const parsed = paymentCallbackSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "invalid body" }, { status: 400 });
  const p = await db.query.payments.findFirst({ where: eq(s.payments.providerRef, parsed.data.providerRef) });
  if (!p) {
    // Wallet top-ups use the same provider callback.
    const t = await db.query.walletTopups.findFirst({ where: eq(s.walletTopups.providerRef, parsed.data.providerRef) });
    if (!t) return Response.json({ error: "unknown reference" }, { status: 404 });
    if (parsed.data.status === "SUCCESSFUL") {
      if (parsed.data.amount !== t.amount) return Response.json({ error: "amount mismatch" }, { status: 409 });
      await clearTopup(t.id, null);
    } else {
      await db.update(s.walletTopups).set({ status: "failed" }).where(and(eq(s.walletTopups.id, t.id), eq(s.walletTopups.status, "pending")));
    }
    return Response.json({ ok: true });
  }
  if (parsed.data.status === "SUCCESSFUL") {
    if (parsed.data.amount !== p.amount) return Response.json({ error: "amount mismatch" }, { status: 409 });
    await clearPayment(null, p.id);
  } else {
    await failPayment(null, p.id);
  }
  return Response.json({ ok: true });
}
