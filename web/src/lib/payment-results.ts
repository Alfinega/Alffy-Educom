import "server-only";
import { and, eq, lt } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { clearPayment, failPayment } from "./fees";
import { providerOfRef } from "./providers";
import { clearTopup } from "./wallet";
import { applyPlatformResult } from "./platform-pay";

export type ResultOutcome = "cleared" | "failed" | "pending" | "unknown" | "amount_mismatch";

/**
 * Applies a provider's final answer for one reference to the fee payment or wallet top-up that carries it. Idempotent:
 * clearPayment, failPayment and clearTopup only move pending rows.
 */
export async function applyResult(providerRef: string, status: "SUCCESSFUL" | "FAILED" | "PENDING", amount: number | null): Promise<ResultOutcome> {
  if (status === "PENDING") return "pending";
  const p = await db.query.payments.findFirst({ where: eq(s.payments.providerRef, providerRef) });
  if (p) {
    if (status === "SUCCESSFUL") {
      if (amount !== null && amount !== p.amount) return "amount_mismatch";
      await clearPayment(null, p.id);
      return "cleared";
    }
    await failPayment(null, p.id);
    return "failed";
  }
  const t = await db.query.walletTopups.findFirst({ where: eq(s.walletTopups.providerRef, providerRef) });
  if (!t) return (await applyPlatformResult(providerRef, status, amount)) ?? "unknown";
  if (status === "SUCCESSFUL") {
    if (amount !== null && amount !== t.amount) return "amount_mismatch";
    await clearTopup(t.id, null);
    return "cleared";
  }
  await db.update(s.walletTopups).set({ status: "failed" }).where(and(eq(s.walletTopups.id, t.id), eq(s.walletTopups.status, "pending")));
  return "failed";
}

/** A provider said something happened to this reference: ask the provider itself before acting (callbacks aren't signed). */
export async function verifyAndApply(providerRef: string): Promise<ResultOutcome> {
  const provider = providerOfRef(providerRef);
  if (!provider.checkStatus) return "unknown";
  const r = await provider.checkStatus(providerRef);
  return applyResult(providerRef, r.status, r.amount);
}

/** Daily: ask the providers about mobile-money payments and top-ups still pending after 15 minutes (a lost callback). */
export async function reconcilePending(now = new Date()) {
  const before = new Date(now.getTime() - 15 * 60_000);
  const pays = await db.select({ ref: s.payments.providerRef }).from(s.payments).where(and(eq(s.payments.status, "pending"), lt(s.payments.createdAt, before)));
  const tops = await db.select({ ref: s.walletTopups.providerRef }).from(s.walletTopups).where(and(eq(s.walletTopups.status, "pending"), lt(s.walletTopups.createdAt, before)));
  const plat = await db.select({ ref: s.platformPayments.providerRef }).from(s.platformPayments).where(and(eq(s.platformPayments.status, "pending"), lt(s.platformPayments.createdAt, before)));
  const out: Record<ResultOutcome, number> = { cleared: 0, failed: 0, pending: 0, unknown: 0, amount_mismatch: 0 };
  for (const { ref } of [...pays, ...tops, ...plat]) {
    if (!ref || !providerOfRef(ref).checkStatus) continue;
    try { out[await verifyAndApply(ref)]++; } catch (e) { console.error(JSON.stringify({ educom: "reconcile_failed", ref, error: e instanceof Error ? e.message : String(e) })); }
  }
  return out;
}
