import "server-only";
import { and, asc, eq, exists, gte, inArray, lte, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { canTeach, myEnrolment, teachScope } from "./learning";
import { CHAT_NO, mayChat } from "./consent-rules";
import { activeYear } from "./queries";

export type OnlineClass = typeof s.onlineClasses.$inferSelect;

/**
 * How someone takes part in a lesson:
 * - host: the teacher who set it up, a teacher of that subject in one of its streams, their HOD, or a school
 *   admin (for whole-school lessons with no subject: admins and HODs). Hosts run the room.
 * - student: a student in the lesson's audience, or a parent joining for their child.
 * - staff: other staff at a whole-school lesson (an assembly) or a staff meeting. At an assembly they take part like
 *   students; at a staff meeting they may speak and use their camera freely (C-EDU-060).
 * - none: may not join.
 */
export type Seat = { role: "host" } | { role: "student"; studentId: string; forChild: boolean } | { role: "staff" } | { role: "none"; /** Why, when it isn't simply another class's lesson. */ why?: string };

export const isSchoolLeader = (ctx: Ctx) =>
  ctx.user.systemRole === "system_master" || ctx.user.systemRole === "system_admin" || ctx.roles.has("institution_admin") || ctx.roles.has("hod");
const isStaff = (ctx: Ctx) => ctx.roles.has("staff") || ctx.roles.has("hod") || ctx.roles.has("institution_admin");

/** The streams a lesson is for (empty for a whole-school lesson). */
export async function streamsOfClass(classId: string) {
  return (await db.select({ id: s.onlineClassStreams.streamId }).from(s.onlineClassStreams).where(eq(s.onlineClassStreams.classId, classId))).map((r) => r.id);
}

/** Active students the lesson is for, with the stream each is in this year. */
export async function audienceStudents(c: OnlineClass) {
  const year = await activeYear(c.schoolId);
  if (!year) return [];
  if (c.audience === "staff") return [];
  const streams = c.audience === "school" ? null : await streamsOfClass(c.id);
  if (streams && !streams.length) return [];
  return db.select({ studentId: s.enrolments.studentId, streamId: s.enrolments.streamId }).from(s.enrolments)
    .innerJoin(s.students, eq(s.students.id, s.enrolments.studentId))
    .where(and(eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active"), eq(s.students.schoolId, c.schoolId),
      streams ? inArray(s.enrolments.streamId, streams) : undefined));
}

/** Children linked to this account (as guardian) in the school. */
export async function myChildren(ctx: Ctx) {
  return db.selectDistinct({ id: s.students.id, name: s.students.firstName, last: s.students.lastName }).from(s.students)
    .innerJoin(s.studentGuardians, eq(s.studentGuardians.studentId, s.students.id))
    .innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId))
    .where(and(eq(s.students.schoolId, ctx.school.id), eq(s.guardians.userId, ctx.user.id)));
}

/** The streams this person's own studies or children are in this year (students and parents). */
export async function familyStreams(ctx: Ctx) {
  const me = ctx.perms.has("learning.study") ? await myEnrolment(ctx) : null;
  const kids = ctx.roles.has("parent") ? await myChildren(ctx) : [];
  const year = await activeYear(ctx.school.id);
  const kidRows = kids.length && year ? await db.select({ studentId: s.enrolments.studentId, streamId: s.enrolments.streamId }).from(s.enrolments)
    .where(and(inArray(s.enrolments.studentId, kids.map((k) => k.id)), eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active"))) : [];
  const rows = [...(me ? [{ studentId: me.student.id, streamId: me.streamId, own: true }] : []), ...kidRows.map((r) => ({ ...r, own: false }))];
  return { me, kids, rows, streamIds: [...new Set(rows.map((r) => r.streamId))] };
}

/** Lessons whose audience includes any of these streams, or the whole school. */
export const forStreams = (streamIds: string[]) => or(
  eq(s.onlineClasses.audience, "school"),
  streamIds.length ? exists(db.select({ x: s.onlineClassStreams.classId }).from(s.onlineClassStreams)
    .where(and(eq(s.onlineClassStreams.classId, s.onlineClasses.id), inArray(s.onlineClassStreams.streamId, streamIds)))) : undefined,
);

export async function seatFor(ctx: Ctx, c: OnlineClass): Promise<Seat> {
  if (c.schoolId !== ctx.school.id) return { role: "none" };
  if (c.hostId === ctx.user.id) return { role: "host" };
  const streams = c.audience === "streams" ? await streamsOfClass(c.id) : [];
  if (ctx.perms.has("learning.teach")) {
    if (!c.subjectId || c.audience !== "streams") { if (isSchoolLeader(ctx)) return { role: "host" }; }
    else for (const st of streams) if (await canTeach(ctx, st, c.subjectId)) return { role: "host" };
  }
  if (c.audience === "staff") return isStaff(ctx) ? { role: "staff" } : { role: "none" };
  const fam = await familyStreams(ctx);
  const inAudience = (streamId: string) => c.audience === "school" || streams.includes(streamId);
  const own = fam.rows.find((r) => r.own && inAudience(r.streamId));
  if (own) return mayChat(fam.me?.student.consents) ? { role: "student", studentId: own.studentId, forChild: false } : { role: "none", why: CHAT_NO };
  const kid = fam.rows.find((r) => !r.own && inAudience(r.streamId));
  if (kid) return { role: "student", studentId: kid.studentId, forChild: true };
  if (c.audience === "school" && isStaff(ctx)) return { role: "staff" };
  return { role: "none" };
}

/** Names for a lesson's audience and subject, for lists and headers. */
export async function audienceLabels(schoolId: string, classIds: string[], t: (en: string) => string = (x) => x) {
  const [streams, links, subjects] = await Promise.all([
    db.select({ id: s.streams.id, name: s.streams.name, level: s.levels.name, levelId: s.levels.id, sort: s.levels.sortOrder }).from(s.streams)
      .innerJoin(s.levels, eq(s.levels.id, s.streams.levelId)).where(eq(s.streams.schoolId, schoolId)),
    classIds.length ? db.select().from(s.onlineClassStreams).where(inArray(s.onlineClassStreams.classId, classIds)) : Promise.resolve([]),
    db.select({ id: s.subjects.id, name: s.subjects.name }).from(s.subjects).where(eq(s.subjects.schoolId, schoolId)),
  ]);
  const audience = (c: Pick<OnlineClass, "id" | "audience">) => {
    if (c.audience === "school") return t("Whole school");
    if (c.audience === "staff") return t("Staff meeting");
    const mine = streams.filter((st) => links.some((l) => l.classId === c.id && l.streamId === st.id)).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
    // A whole level reads as "S4 (all streams)"; otherwise each stream is listed.
    const parts: string[] = [];
    for (const levelId of [...new Set(mine.map((m) => m.levelId))]) {
      const inLevel = mine.filter((m) => m.levelId === levelId), all = streams.filter((x) => x.levelId === levelId);
      parts.push(inLevel.length === all.length && all.length > 1 ? t("%s (all streams)").replace("%s", inLevel[0].level) : inLevel.map((m) => `${m.level} ${m.name}`).join(", "));
    }
    return parts.join(", ") || t("No class");
  };
  const subject = (id: string | null) => (id ? subjects.find((x) => x.id === id)?.name ?? "?" : t("General"));
  return { audience, subject };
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

/** How long the lesson actually ran, in minutes: the planned length, or less if the teacher ended it early. */
export function heldMinutes(c: { minutes: number; startedAt: Date | null; endedAt: Date | null }) {
  if (!c.startedAt) return c.minutes;
  const ran = ((c.endedAt?.getTime() ?? Date.now()) - c.startedAt.getTime()) / 60_000;
  return Math.max(1, Math.min(c.minutes, ran));
}

/**
 * A student counts as having attended when they were in for at least half of the time the lesson actually ran
 * (capped at 20 minutes), so a lesson the teacher ends early doesn't mark everyone missed.
 */
export const attendedEnough = (secondsIn: number, c: { minutes: number; startedAt: Date | null; endedAt: Date | null }) =>
  secondsIn >= Math.min(heldMinutes(c) * 30, 20 * 60);

/** Rough data use per hour on each setting, so families on bundles can choose. */
export const DATA_MODES = {
  audio: { label: "Sound only", perHour: "about 15 MB an hour" },
  low: { label: "Low video", perHour: "about 80 MB an hour" },
  normal: { label: "Normal video", perHour: "about 250 MB an hour" },
} as const;

export const kampalaTime = (d: Date, loc = "en-GB") => d.toLocaleString(loc, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });

/**
 * Live lessons and those coming up in the next 7 days that this person can join: for teachers, the ones they
 * host or that are for streams they teach; for students and parents, the ones for their (children's) classes.
 * Used by the portal and the apps' home screen.
 */
export async function upcomingFor(ctx: Ctx, limit = 6) {
  let where;
  if (ctx.perms.has("learning.teach")) {
    const scope = await teachScope(ctx);
    if (scope && !scope.departments.length) where = or(eq(s.onlineClasses.hostId, ctx.user.id), forStreams([...new Set(scope.pairs.map((p) => p.streamId))]), eq(s.onlineClasses.audience, "staff"));
  } else {
    const fam = await familyStreams(ctx);
    if (!fam.streamIds.length) return [];
    where = forStreams(fam.streamIds);
  }
  const now = new Date();
  const rows = await db.select().from(s.onlineClasses).where(and(
    eq(s.onlineClasses.schoolId, ctx.school.id), where,
    or(eq(s.onlineClasses.status, "live"), and(eq(s.onlineClasses.status, "scheduled"), gte(s.onlineClasses.startsAt, new Date(now.getTime() - 3 * 3600_000)), lte(s.onlineClasses.startsAt, new Date(now.getTime() + 7 * 86_400_000)))),
  )).orderBy(asc(s.onlineClasses.startsAt)).limit(50);
  rows.sort((a, b) => (a.status === "live" ? 0 : 1) - (b.status === "live" ? 0 : 1) || a.startsAt.getTime() - b.startsAt.getTime());
  const labels = await audienceLabels(ctx.school.id, rows.map((r) => r.id));
  return rows.slice(0, limit).map((r) => ({
    id: r.id, title: r.title, status: r.status as "live" | "scheduled", startsAt: r.startsAt.toISOString(), minutes: r.minutes,
    subject: labels.subject(r.subjectId), audience: labels.audience(r),
  }));
}
