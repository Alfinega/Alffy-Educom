import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db, schema as s, type Tx } from "@/db";
import { hashPassword } from "./password";

/**
 * Sets (or creates) the Better Auth email+password login for a user. Used when a school adds a person,
 * imports staff, or an admin issues a temporary password. Same hash format Better Auth is configured with.
 */
export async function setPassword(userId: string, password: string, tx?: Tx) {
  const q = tx ?? db;
  const hash = await hashPassword(password);
  const existing = await q.query.accounts.findFirst({ where: and(eq(s.accounts.userId, userId), eq(s.accounts.providerId, "credential")) });
  if (existing) await q.update(s.accounts).set({ password: hash, updatedAt: new Date() }).where(eq(s.accounts.id, existing.id));
  else await q.insert(s.accounts).values({ id: randomUUID(), accountId: userId, providerId: "credential", userId, password: hash });
}

/** Creates a user with a temporary password they must change at first sign-in. */
export async function createUserWithPassword(v: { email: string; name: string; phone?: string | null }, password: string, tx?: Tx) {
  const q = tx ?? db;
  const [u] = await q.insert(s.users).values({ email: v.email.trim().toLowerCase(), name: v.name, phone: v.phone ?? null, mustChangePassword: true }).returning();
  await setPassword(u.id, password, tx);
  return u;
}
