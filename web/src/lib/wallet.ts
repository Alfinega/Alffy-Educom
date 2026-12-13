import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, gte, inArray, sum } from "drizzle-orm";
import { db, schema as s, type Tx } from "@/db";
import { UserError } from "./errors";
import { ageOn } from "./community-rules";

type Entry = { account: (typeof s.walletAccount.enumValues)[number]; walletId?: string | null; amount: number; category: (typeof s.walletCategory.enumValues)[number] };
type Meta = { memo: string; by?: string | null; role?: string | null; purchaseId?: string | null; topupId?: string | null };

/** Post one balanced transaction. The database also refuses an unbalanced one at commit. */
export async function post(tx: Tx, entries: Entry[], meta: Meta) {
  if (entries.reduce((t, e) => t + e.amount, 0) !== 0) throw new Error("Unbalanced wallet transaction");
  if (entries.some((e) => !Number.isSafeInteger(e.amount))) throw new Error("Amounts must be whole shillings");
  const txnId = randomUUID();
  await tx.insert(s.walletEntries).values(entries.map((e) => ({
    txnId, account: e.account, walletId: e.walletId ?? null, amount: e.amount, category: e.category,
    memo: meta.memo, createdBy: meta.by ?? null, createdRole: meta.role ?? null, purchaseId: meta.purchaseId ?? null, topupId: meta.topupId ?? null,
  })));
  return txnId;
}

export async function ensureWallet(userId: string, schoolId: string, tx: Tx | typeof db = db) {
  await tx.insert(s.wallets).values({ userId, schoolId }).onConflictDoNothing();
  return (await tx.query.wallets.findFirst({ where: eq(s.wallets.userId, userId) }))!;
}

/** Always calculated from the ledger, never stored. */
export async function balanceOf(walletId: string, tx: Tx | typeof db = db): Promise<number> {
  const [r] = await tx.select({ b: sum(s.walletEntries.amount) }).from(s.walletEntries).where(and(eq(s.walletEntries.account, "wallet"), eq(s.walletEntries.walletId, walletId)));
  return Number(r?.b ?? 0);
}

export async function balancesOf(walletIds: string[]) {
  if (!walletIds.length) return new Map<string, number>();
  const rows = await db.select({ id: s.walletEntries.walletId, b: sum(s.walletEntries.amount) }).from(s.walletEntries)
    .where(and(eq(s.walletEntries.account, "wallet"), inArray(s.walletEntries.walletId, walletIds))).groupBy(s.walletEntries.walletId);
  return new Map(rows.map((r) => [r.id!, Number(r.b ?? 0)]));
}

/** Money that left the wallet for purchases since midnight Kampala time (refunds don't give the limit back). */
export async function spentToday(walletId: string, tx: Tx | typeof db = db): Promise<number> {
  const midnight = new Date(`${new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10)}T00:00:00+03:00`);
  const [r] = await tx.select({ b: sum(s.walletEntries.amount) }).from(s.walletEntries)
    .where(and(eq(s.walletEntries.walletId, walletId), eq(s.walletEntries.category, "escrow_hold"), gte(s.walletEntries.createdAt, midnight)));
  return -Number(r?.b ?? 0);
}

/** Lock a wallet row for the rest of the transaction, so two purchases can't spend the same shilling. */
export async function lockWallet(tx: Tx, walletId: string) {
  const [w] = await tx.select().from(s.wallets).where(eq(s.wallets.id, walletId)).for("update");
  if (!w) throw new UserError("Wallet not found");
  return w;
}

/** A student's own record in this school (for age and parent links), or null for adults. */
export async function studentOf(userId: string, schoolId: string) {
  return (await db.query.students.findFirst({ where: and(eq(s.students.userId, userId), eq(s.students.schoolId, schoolId)) })) ?? null;
}
export const ageOfStudent = (st: { dateOfBirth: string } | null) => (st ? ageOn(st.dateOfBirth) : null);

/** Parents (users) linked to a student. */
export async function parentsOf(studentId: string): Promise<string[]> {
  const rows = await db.select({ u: s.guardians.userId }).from(s.studentGuardians).innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId))
    .where(eq(s.studentGuardians.studentId, studentId));
  return rows.map((r) => r.u).filter((u): u is string => !!u);
}

/** Credit a cleared top-up. Idempotent: a second call does nothing. */
export async function clearTopup(topupId: string, by: { id: string; role: string } | null) {
  return db.transaction(async (tx) => {
    const [t] = await tx.select().from(s.walletTopups).where(eq(s.walletTopups.id, topupId)).for("update");
    if (!t) throw new UserError("Top-up not found");
    if (t.status !== "pending") return false;
    await tx.update(s.walletTopups).set({ status: "cleared", clearedAt: new Date(), clearedBy: by?.id ?? null }).where(eq(s.walletTopups.id, t.id));
    await post(tx, [
      { account: "wallet", walletId: t.walletId, amount: t.amount, category: "topup" },
      { account: "topup_clearing", amount: -t.amount, category: "topup" },
    ], { memo: `Top-up by ${t.method === "cash" ? "cash at the bursar" : t.method}`, by: by?.id, role: by?.role ?? "provider", topupId: t.id });
    return true;
  });
}

