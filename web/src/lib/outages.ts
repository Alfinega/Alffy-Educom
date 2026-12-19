import "server-only";
import { and, eq, gte, isNull, lte, or, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { audit } from "./audit";
import { UserError } from "./errors";
import { deadline, outageMinutes, reopensAfterOutage } from "./exams";

type Actor = { user: { id: string }; school: { id: string } | null; impersonation?: { id: string; by: { id: string } } | null } | null;

/**
 * Records an outage and gives every exam attempt it interrupted the lost minutes back (spec 5.9, safeguard 5).
 * Attempts the system auto-submitted during the outage are reopened with their saved answers. Safe to run again:
 * an attempt is credited at most once per outage.
 */
export async function recordOutage(actor: Actor, v: { schoolId: string | null; startedAt: Date; endedAt: Date; reason: string }) {
  // The same minutes are never given back twice: refuse an outage that overlaps one already recorded for the same place or the whole platform.
  const clash = await db.query.serviceOutages.findFirst({ where: and(
    lte(s.serviceOutages.startedAt, v.endedAt), gte(s.serviceOutages.endedAt, v.startedAt),
    v.schoolId ? or(isNull(s.serviceOutages.schoolId), eq(s.serviceOutages.schoolId, v.schoolId)) : undefined,
  ) });
  if (clash) throw new UserError("That time overlaps an outage already recorded. Students already got those minutes back.");
  const [o] = await db.insert(s.serviceOutages).values({ ...v, createdBy: actor?.user.id || null }).returning();
  const r = await creditOutage(actor, o.id);
  await audit(actor && { ...actor, school: v.schoolId ? { id: v.schoolId } : null }, "outage.record", "service_outage", o.id, { ...r, reason: v.reason, from: v.startedAt, to: v.endedAt });
  return { outage: o, ...r };
}

export async function creditOutage(actor: Actor, outageId: string) {
  const o = await db.query.serviceOutages.findFirst({ where: eq(s.serviceOutages.id, outageId) });
  if (!o) return { credited: 0, reopened: 0 };
  // Attempts started before the outage ended, in exams that were open at some point during it.
  const rows = await db.select({ a: s.examAttempts, e: s.exams }).from(s.examAttempts).innerJoin(s.exams, eq(s.exams.id, s.examAttempts.examId))
    .where(and(
      lte(s.examAttempts.startedAt, o.endedAt), lte(s.exams.opensAt, o.endedAt), gte(s.exams.closesAt, sql`${o.startedAt}::timestamptz - interval '1 day'`),
      o.schoolId ? eq(s.exams.schoolId, o.schoolId) : undefined,
      or(isNull(s.examAttempts.submittedAt), eq(s.examAttempts.autoSubmitted, true)),
    ));
  let credited = 0, reopened = 0;
  for (const { a, e } of rows) {
    const mins = outageMinutes(a.startedAt, deadline(e, a), o);
    if (!mins) continue;
    const reopen = reopensAfterOutage(a, o, e.graceMin);
    if (a.submittedAt && !reopen) continue;
    await db.transaction(async (tx) => {
      const [c] = await tx.insert(s.examOutageCredits).values({ outageId: o.id, attemptId: a.id, minutes: mins, reopened: reopen }).onConflictDoNothing().returning();
      if (!c) return; // already credited
      if (reopen) await tx.execute(sql`select set_config('educom.reopen_attempt', ${a.id}, true)`);
      await tx.update(s.examAttempts).set({ extraMin: a.extraMin + mins, ...(reopen ? { submittedAt: null, autoSubmitted: false } : {}) }).where(eq(s.examAttempts.id, a.id));
      await audit(actor && { ...actor, school: { id: e.schoolId } }, "exam.outage_credit", "exam_attempt", a.id, { outageId: o.id, minutes: mins, reopened: reopen }, tx);
      credited++;
      if (reopen) reopened++;
    });
  }
  return { credited, reopened };
}
