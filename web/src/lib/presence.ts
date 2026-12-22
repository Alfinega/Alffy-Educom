import "server-only";
/* Online status for chat (C-EDU-058). Written at most once a minute per person; never from a support sign-in or a safeguarding reader. */
import { inArray, lt } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { TOUCH_MS } from "@/lib/presence-rules";

export async function touchSeen(userId: string) {
  await db.insert(s.userPresence).values({ userId, lastSeenAt: new Date() })
    .onConflictDoUpdate({ target: s.userPresence.userId, set: { lastSeenAt: new Date() }, setWhere: lt(s.userPresence.lastSeenAt, new Date(Date.now() - TOUCH_MS)) });
}

export async function presenceOf(ids: string[]) {
  if (!ids.length) return new Map<string, typeof s.userPresence.$inferSelect>();
  const rows = await db.select().from(s.userPresence).where(inArray(s.userPresence.userId, ids));
  return new Map(rows.map((r) => [r.userId, r]));
}

export async function setPresencePrefs(userId: string, v: { showOnline: boolean; readReceipts: boolean }) {
  await db.insert(s.userPresence).values({ userId, ...v }).onConflictDoUpdate({ target: s.userPresence.userId, set: v });
}
