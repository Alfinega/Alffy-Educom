import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { canTeach, myEnrolment } from "./learning";
import { activeYear } from "./queries";

export type OnlineClass = typeof s.onlineClasses.$inferSelect;

/**
 * How someone takes part in a lesson:
 * - host: a teacher of that class and subject (or their HOD, or a school admin). Hosts run the room.
 * - student: a student of the class, or a parent joining for their child (young children often use a parent's phone).
 * - none: may not join.
 */
export type Seat = { role: "host" } | { role: "student"; studentId: string; forChild: boolean } | { role: "none" };

/** Students in this class this year, enrolled and active. */
async function enrolledIn(streamId: string, studentIds: string[]) {
  const year = await activeYear((await db.query.streams.findFirst({ where: eq(s.streams.id, streamId) }))?.schoolId ?? "");
  if (!year || !studentIds.length) return [];
  const rows = await db.select({ id: s.enrolments.studentId }).from(s.enrolments)
    .where(and(eq(s.enrolments.streamId, streamId), eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active")));
  const set = new Set(rows.map((r) => r.id));
  return studentIds.filter((id) => set.has(id));
}

/** Children linked to this account (as guardian) in the school. */
export async function myChildren(ctx: Ctx) {
  return db.selectDistinct({ id: s.students.id, name: s.students.firstName, last: s.students.lastName }).from(s.students)
    .innerJoin(s.studentGuardians, eq(s.studentGuardians.studentId, s.students.id))
    .innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId))
    .where(and(eq(s.students.schoolId, ctx.school.id), eq(s.guardians.userId, ctx.user.id)));
}

export async function seatFor(ctx: Ctx, c: OnlineClass): Promise<Seat> {
  if (c.schoolId !== ctx.school.id) return { role: "none" };
  if (c.hostId === ctx.user.id || (await canTeach(ctx, c.streamId, c.subjectId))) return { role: "host" };
  if (ctx.perms.has("learning.study")) {
    const me = await myEnrolment(ctx);
    if (me && me.streamId === c.streamId) return { role: "student", studentId: me.student.id, forChild: false };
  }
  if (ctx.roles.has("parent")) {
    const kids = await enrolledIn(c.streamId, (await myChildren(ctx)).map((k) => k.id));
    if (kids[0]) return { role: "student", studentId: kids[0], forChild: true };
  }
  return { role: "none" };
}

/** The lesson, only if it belongs to the person's active school. */
export async function findClass(ctx: Ctx, id: string) {
  return db.query.onlineClasses.findFirst({ where: and(eq(s.onlineClasses.id, id), eq(s.onlineClasses.schoolId, ctx.school.id)) });
}

/** A lesson may be opened from 15 minutes before its start time until 3 hours after. */
export function canStartNow(c: OnlineClass, now = new Date()) {
  const t = c.startsAt.getTime();
  return c.status === "scheduled" && now.getTime() >= t - 15 * 60_000 && now.getTime() <= t + 3 * 3600_000;
}

/** Someone is counted as in the room while their device keeps checking in (every few seconds). */
export const PRESENCE_MS = 15_000;
export const isPresent = (p: { lastSeenAt: Date; leftAt: Date | null; removedAt: Date | null }, now = Date.now()) =>
  !p.leftAt && !p.removedAt && now - p.lastSeenAt.getTime() < PRESENCE_MS;

/** A student counts as having attended when they were in for at least half the lesson (or 20 minutes). */
export const attendedEnough = (secondsIn: number, minutes: number) => secondsIn >= Math.min(minutes * 30, 20 * 60);

/** Rough data use per hour on each setting, so families on bundles can choose. */
export const DATA_MODES = {
  audio: { label: "Sound only", perHour: "about 15 MB an hour" },
  low: { label: "Low video", perHour: "about 80 MB an hour" },
  normal: { label: "Normal video", perHour: "about 250 MB an hour" },
} as const;

export const kampalaTime = (d: Date) => d.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });
