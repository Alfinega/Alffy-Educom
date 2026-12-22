"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { Forbidden, requirePerm } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { canTeach } from "@/lib/learning";
import { moderate } from "@/lib/moderation";
import { assertFeature } from "@/lib/safety";
import { onOnlineClass } from "@/lib/notify-events";
import { attendedEnough, audienceStudents, canStartNow, findClass, isSchoolLeader, seatFor } from "@/lib/online-classes";
import type { FormState } from "@/components/action-form";
import { flag, formId, readField } from "@/lib/form";

const kampala = (local: string) => new Date(`${local}:00+03:00`); // the form gives Kampala wall-clock time

const scheduleSchema = z.object({
  subjectId: z.union([z.uuid(), z.literal("")]),
  audience: z.enum(["streams", "school", "staff"], "Choose who the lesson is for"),
  title: z.string().trim().min(3, "Give the lesson a title").max(120),
  agenda: z.string().trim().max(2000).optional().default(""),
  startsAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose a date and time"),
  minutes: z.coerce.number().int().min(10, "At least 10 minutes").max(240, "At most 4 hours"),
});

export async function scheduleClass(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("learning.teach");
    await assertFeature(ctx.school.id, "online_classes");
    const v = scheduleSchema.parse(Object.fromEntries(fd));
    const subjectId = v.subjectId || null;
    const leader = isSchoolLeader(ctx);
    if (subjectId && !(await db.query.subjects.findFirst({ where: and(eq(s.subjects.id, subjectId), eq(s.subjects.schoolId, ctx.school.id)) }))) throw new UserError("Choose a subject");

    // Who it's for: ticked streams, plus every stream of each ticked class (level), or the whole school.
    let streamIds: string[] = [];
    if (v.audience === "school" || v.audience === "staff") {
      if (!leader) throw new Forbidden(v.audience === "staff" ? "Only school admins and heads of department can call a staff meeting." : "Only school admins and heads of department can hold a lesson for the whole school.");
    } else {
      const picked = z.array(z.uuid()).parse(fd.getAll("streams").map(String));
      const levels = z.array(z.uuid()).parse(fd.getAll("levels").map(String));
      const rows = await db.select({ id: s.streams.id, levelId: s.streams.levelId }).from(s.streams).where(eq(s.streams.schoolId, ctx.school.id));
      streamIds = [...new Set(rows.filter((r) => picked.includes(r.id) || levels.includes(r.levelId)).map((r) => r.id))];
      if (!streamIds.length) throw new UserError("Tick at least one class or stream, or choose the whole school.");
    }
    if (!subjectId && !leader) throw new UserError("Choose the subject you're teaching.");
    if (subjectId && v.audience === "staff") throw new UserError("A staff meeting has no subject. Choose \"No subject\".");
    const waitingRoom = readField(fd, "waitingRoom", flag);
    if (subjectId && v.audience === "streams") {
      const notMine: string[] = [];
      for (const st of streamIds) if (!(await canTeach(ctx, st, subjectId))) notMine.push(st);
      if (notMine.length) {
        const names = await db.select({ n: s.streams.name, l: s.levels.name }).from(s.streams).innerJoin(s.levels, eq(s.levels.id, s.streams.levelId)).where(inArray(s.streams.id, notMine));
        throw new Forbidden(`You don't teach this subject in ${names.map((x) => `${x.l} ${x.n}`).join(", ")}. Untick those, or ask their teacher or your head of department.`);
      }
    }

    // "Start now" opens the lesson straight away instead of waiting for a set time.
    const now = readField(fd, "now", flag);
    const startsAt = now ? new Date() : kampala(v.startsAt);
    if (!now && startsAt.getTime() < Date.now() - 15 * 60_000) throw new UserError("That time has already passed.");
    const title = await moderate(ctx, "online class", v.title);
    const agenda = v.agenda ? await moderate(ctx, "online class", v.agenda) : "";
    const c = await db.transaction(async (tx) => {
      const [row] = await tx.insert(s.onlineClasses).values({
        schoolId: ctx.school.id, audience: v.audience, subjectId, hostId: ctx.user.id, title, agenda, startsAt, minutes: v.minutes, createdBy: ctx.user.id, waitingRoom,
        ...(now ? { status: "live" as const, startedAt: startsAt } : {}),
      }).returning();
      if (streamIds.length) await tx.insert(s.onlineClassStreams).values(streamIds.map((streamId) => ({ classId: row.id, streamId })));
      return row;
    });
    const students = await audienceStudents(c);
    await onOnlineClass(ctx, c, now ? "live" : "scheduled", students.map((x) => x.studentId));
    await audit(ctx, "online_class.schedule", "online_class", c.id, { audience: c.audience, streams: streamIds, subjectId, startsAt: c.startsAt });
    revalidatePath("/online-classes");
    revalidatePath("/portal");
    if (now) redirect(`/online-classes/${c.id}`);
    return c.audience === "staff" ? `Staff meeting “${title}” is on the schedule. All staff have been told.`
      : `“${title}” is on the schedule. ${students.length} students${c.audience === "school" ? ", their parents and all staff" : " and their parents"} have been told.`;
  });
}

async function hostOf(id: unknown) {
  const ctx = await requirePerm("learning.teach");
  const c = await findClass(ctx, z.uuid().parse(id));
  if (!c) throw new UserError("Lesson not found");
  if ((await seatFor(ctx, c)).role !== "host") throw new Forbidden();
  return { ctx, c };
}

export async function cancelClass(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const { ctx, c } = await hostOf(readField(fd, "id", formId));
    if (c.status !== "scheduled") throw new UserError("Only a lesson that hasn't started can be cancelled.");
    await db.update(s.onlineClasses).set({ status: "cancelled" }).where(eq(s.onlineClasses.id, c.id));
    await onOnlineClass(ctx, c, "cancelled", (await audienceStudents(c)).map((x) => x.studentId));
    await audit(ctx, "online_class.cancel", "online_class", c.id);
    revalidatePath("/online-classes");
    revalidatePath("/portal");
    return "Cancelled. Everyone it was for has been told.";
  });
}

export async function startClass(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const { ctx, c } = await hostOf(readField(fd, "id", formId));
    await assertFeature(ctx.school.id, "online_classes");
    if (c.status === "live") return "The lesson is already live.";
    if (!canStartNow(c)) throw new UserError("A lesson can be started from 15 minutes before its time until 3 hours after.");
    await db.update(s.onlineClasses).set({ status: "live", startedAt: new Date() }).where(and(eq(s.onlineClasses.id, c.id), eq(s.onlineClasses.status, "scheduled")));
    await onOnlineClass(ctx, c, "live", (await audienceStudents(c)).map((x) => x.studentId));
    await audit(ctx, "online_class.start", "online_class", c.id);
    revalidatePath(`/online-classes/${c.id}`);
    revalidatePath("/online-classes");
    revalidatePath("/portal");
    return "You're live. Students can join now.";
  });
}

export async function endClass(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const { ctx, c } = await hostOf(readField(fd, "id", formId));
    if (c.status !== "live") throw new UserError("This lesson isn't live.");
    const now = new Date();
    await db.update(s.onlineClasses).set({ status: "ended", endedAt: now }).where(eq(s.onlineClasses.id, c.id));
    // Everyone still in gets the seconds since their last check-in, so the end of the lesson counts too.
    const P = s.onlineClassParticipants;
    await db.update(P).set({ secondsIn: sql`${P.secondsIn} + case when ${P.leftAt} is null and now() - ${P.lastSeenAt} < interval '90 seconds' then greatest(0, extract(epoch from now() - ${P.lastSeenAt})::int) else 0 end` })
      .where(eq(P.classId, c.id));
    await db.update(P).set({ leftAt: now, tracks: [], handUpAt: null, canSpeak: false }).where(and(eq(P.classId, c.id), isNull(P.leftAt)));
    await audit(ctx, "online_class.end", "online_class", c.id);
    revalidatePath(`/online-classes/${c.id}`);
    revalidatePath("/online-classes");
    revalidatePath("/portal");
    return "Lesson ended. The attendance list is below.";
  });
}

/** Copies who attended into the day's register, only for students who have no mark for that day yet. */
export async function markRegister(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const { ctx, c } = await hostOf(readField(fd, "id", formId));
    if (!ctx.perms.has("attendance.mark")) throw new Forbidden("You can't mark the register.");
    if (c.status !== "ended") throw new UserError("End the lesson first.");
    const date = (c.startedAt ?? c.startsAt).toLocaleDateString("en-CA", { timeZone: "Africa/Kampala" });
    const kids = await audienceStudents(c);
    if (!kids.length) throw new UserError("Nobody is enrolled in the classes this lesson was for.");
    const ids = kids.map((k) => k.studentId);
    const seen = await db.select().from(s.onlineClassParticipants).where(and(eq(s.onlineClassParticipants.classId, c.id), inArray(s.onlineClassParticipants.studentId, ids)));
    const existing = await db.select({ id: s.attendance.id, studentId: s.attendance.studentId, status: s.attendance.status }).from(s.attendance).where(and(eq(s.attendance.date, date), inArray(s.attendance.studentId, ids)));
    const marked = new Set(existing.map((r) => r.studentId));
    const secs = new Map<string, number>();
    for (const p of seen) if (p.studentId) secs.set(p.studentId, (secs.get(p.studentId) ?? 0) + p.secondsIn);
    const rows = kids.filter((k) => !marked.has(k.studentId)).map((k) => ({
      schoolId: ctx.school.id, streamId: k.streamId, studentId: k.studentId, date, markedBy: ctx.user.id,
      status: (attendedEnough(secs.get(k.studentId) ?? 0, c) ? "present" : "absent") as "present" | "absent",
      note: `Online class: ${c.title}`,
    }));
    if (rows.length) await db.insert(s.attendance).values(rows).onConflictDoNothing();
    // A student already marked absent that day who was in this lesson was there after all. Other marks
    // (present, late, excused) are never changed.
    const fix = existing.filter((r) => r.status === "absent" && attendedEnough(secs.get(r.studentId) ?? 0, c));
    if (fix.length) await db.update(s.attendance).set({ status: "present", note: `Online class: ${c.title}`, markedBy: ctx.user.id }).where(inArray(s.attendance.id, fix.map((r) => r.id)));
    await audit(ctx, "online_class.register", "online_class", c.id, { date, added: rows.length, absentToPresent: fix.map((r) => r.studentId) });
    revalidatePath(`/online-classes/${c.id}`);
    revalidatePath("/attendance");
    const parts = [
      rows.length ? `${rows.length} marked from this lesson` : "",
      fix.length ? `${fix.length} changed from absent to present because they were in the lesson` : "",
    ].filter(Boolean);
    return parts.length ? `Register for ${date}: ${parts.join("; ")}. Other marks were left as they were.` : "Everyone already had a mark for that day, so nothing changed.";
  });
}
