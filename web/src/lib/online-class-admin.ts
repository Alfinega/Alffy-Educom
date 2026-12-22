import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { Forbidden, type Ctx } from "./auth";
import { audit } from "./audit";
import { UserError } from "./errors";
import { canTeach } from "./learning";
import { moderate } from "./moderation";
import { assertFeature } from "./safety";
import { onOnlineClass } from "./notify-events";
import { attendedEnough, audienceStudents, findClass, heldMinutes, isSchoolLeader, seatFor, type OnlineClass } from "./online-classes";

export type ScheduleInput = {
  subjectId: string | null;
  audience: "streams" | "school" | "staff";
  /** Streams ticked one by one, and classes (levels) whose every stream is included. */
  streamIds: string[];
  levelIds: string[];
  title: string;
  agenda: string;
  /** null: start now. */
  startsAt: Date | null;
  minutes: number;
  waitingRoom: boolean;
};

/** Schedules (or starts) an online class or staff meeting. Shared by the screen and the developer API. */
export async function scheduleOnlineClass(ctx: Ctx, v: ScheduleInput): Promise<{ c: OnlineClass; told: number }> {
  if (!ctx.perms.has("learning.teach")) throw new Forbidden("You can't hold online classes.");
  if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
  await assertFeature(ctx.school.id, "online_classes");
  const title = v.title.trim(), agenda0 = v.agenda.trim();
  if (title.length < 3 || title.length > 120) throw new UserError("Give the lesson a title of 3 to 120 characters.");
  if (agenda0.length > 2000) throw new UserError("Keep what to prepare under 2,000 characters.");
  if (!Number.isInteger(v.minutes) || v.minutes < 10 || v.minutes > 240) throw new UserError("A lesson lasts 10 minutes to 4 hours.");
  const leader = isSchoolLeader(ctx);
  const subjectId = v.subjectId || null;
  if (subjectId && !(await db.query.subjects.findFirst({ where: and(eq(s.subjects.id, subjectId), eq(s.subjects.schoolId, ctx.school.id)) }))) throw new UserError("Choose a subject");

  let streamIds: string[] = [];
  if (v.audience === "school" || v.audience === "staff") {
    if (!leader) throw new Forbidden(v.audience === "staff" ? "Only school admins and heads of department can call a staff meeting." : "Only school admins and heads of department can hold a lesson for the whole school.");
  } else {
    const rows = await db.select({ id: s.streams.id, levelId: s.streams.levelId }).from(s.streams).where(eq(s.streams.schoolId, ctx.school.id));
    streamIds = [...new Set(rows.filter((r) => v.streamIds.includes(r.id) || v.levelIds.includes(r.levelId)).map((r) => r.id))];
    if (!streamIds.length) throw new UserError("Tick at least one class or stream, or choose the whole school.");
  }
  if (!subjectId && !leader) throw new UserError("Choose the subject you're teaching.");
  if (subjectId && v.audience === "staff") throw new UserError("A staff meeting has no subject. Choose \"No subject\".");
  if (subjectId && v.audience === "streams") {
    const notMine: string[] = [];
    for (const st of streamIds) if (!(await canTeach(ctx, st, subjectId))) notMine.push(st);
    if (notMine.length) {
      const names = await db.select({ n: s.streams.name, l: s.levels.name }).from(s.streams).innerJoin(s.levels, eq(s.levels.id, s.streams.levelId)).where(inArray(s.streams.id, notMine));
      throw new Forbidden(`You don't teach this subject in ${names.map((x) => `${x.l} ${x.n}`).join(", ")}. Untick those, or ask their teacher or your head of department.`);
    }
  }
  const now = v.startsAt === null;
  const startsAt = v.startsAt ?? new Date();
  if (!now && startsAt.getTime() < Date.now() - 15 * 60_000) throw new UserError("That time has already passed.");
  const cleanTitle = await moderate(ctx, "online class", title);
  const agenda = agenda0 ? await moderate(ctx, "online class", agenda0) : "";
  const c = await db.transaction(async (tx) => {
    const [row] = await tx.insert(s.onlineClasses).values({
      schoolId: ctx.school.id, audience: v.audience, subjectId, hostId: ctx.user.id, title: cleanTitle, agenda, startsAt, minutes: v.minutes, createdBy: ctx.user.id, waitingRoom: v.waitingRoom,
      ...(now ? { status: "live" as const, startedAt: startsAt } : {}),
    }).returning();
    if (streamIds.length) await tx.insert(s.onlineClassStreams).values(streamIds.map((streamId) => ({ classId: row.id, streamId })));
    return row;
  });
  const students = await audienceStudents(c);
  await onOnlineClass(ctx, c, now ? "live" : "scheduled", students.map((x) => x.studentId));
  await audit(ctx, "online_class.schedule", "online_class", c.id, { audience: c.audience, streams: streamIds, subjectId, startsAt: c.startsAt, waitingRoom: v.waitingRoom });
  return { c, told: students.length };
}

/** The class, if this person runs it. */
export async function hostedClass(ctx: Ctx, id: string) {
  const c = await findClass(ctx, id);
  if (!c) throw new UserError("Lesson not found");
  if ((await seatFor(ctx, c)).role !== "host") throw new Forbidden("Only the lesson's host can do that.");
  return c;
}

export async function cancelOnlineClass(ctx: Ctx, id: string) {
  if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
  const c = await hostedClass(ctx, id);
  if (c.status !== "scheduled") throw new UserError("Only a lesson that hasn't started can be cancelled.");
  await db.update(s.onlineClasses).set({ status: "cancelled" }).where(eq(s.onlineClasses.id, c.id));
  await onOnlineClass(ctx, c, "cancelled", (await audienceStudents(c)).map((x) => x.studentId));
  await audit(ctx, "online_class.cancel", "online_class", c.id);
  return c;
}

/** Who joined and for how long. Hosts only. */
export async function classAttendance(ctx: Ctx, id: string) {
  const c = await hostedClass(ctx, id);
  const rows = await db.select({ p: s.onlineClassParticipants, name: s.users.name }).from(s.onlineClassParticipants)
    .innerJoin(s.users, eq(s.users.id, s.onlineClassParticipants.userId)).where(eq(s.onlineClassParticipants.classId, c.id));
  return {
    c, heldMinutes: Math.round(heldMinutes(c)),
    people: rows.map((r) => ({ userId: r.p.userId, name: r.name, role: r.p.role, studentId: r.p.studentId, secondsIn: r.p.secondsIn, attended: attendedEnough(r.p.secondsIn, c), waiting: r.p.waiting, removed: !!r.p.removedAt })),
  };
}
