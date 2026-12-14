"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { Forbidden, requirePerm } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { canTeach } from "@/lib/learning";
import { moderate } from "@/lib/moderation";
import { assertFeature } from "@/lib/safety";
import { onOnlineClass, studentsIn } from "@/lib/notify-events";
import { attendedEnough, canStartNow, findClass } from "@/lib/online-classes";
import type { FormState } from "@/components/action-form";

const kampala = (local: string) => new Date(`${local}:00+03:00`); // the form gives Kampala wall-clock time

const scheduleSchema = z.object({
  streamId: z.uuid("Choose a class"), subjectId: z.uuid("Choose a subject"),
  title: z.string().trim().min(3, "Give the lesson a title").max(120),
  agenda: z.string().trim().max(2000).optional().default(""),
  startsAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose a date and time"),
  minutes: z.coerce.number().int().min(10, "At least 10 minutes").max(240, "At most 4 hours"),
});

export async function scheduleClass(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("learning.teach");
    await assertFeature(ctx.school.id, "online_classes");
    const [streamId, subjectId] = String(fd.get("pair") ?? "").split("|");
    const v = scheduleSchema.parse({ ...Object.fromEntries(fd), streamId, subjectId });
    if (!(await canTeach(ctx, v.streamId, v.subjectId))) throw new Forbidden("You can only hold online classes for classes and subjects you teach.");
    // "Start now" opens the lesson straight away instead of waiting for a set time.
    const now = fd.get("now") === "1";
    const startsAt = now ? new Date() : kampala(v.startsAt);
    if (!now && startsAt.getTime() < Date.now() - 15 * 60_000) throw new UserError("That time has already passed.");
    const title = await moderate(ctx, "online class", v.title);
    const agenda = v.agenda ? await moderate(ctx, "online class", v.agenda) : "";
    const [c] = await db.insert(s.onlineClasses).values({
      schoolId: ctx.school.id, streamId: v.streamId, subjectId: v.subjectId, hostId: ctx.user.id, title, agenda, startsAt, minutes: v.minutes, createdBy: ctx.user.id,
      ...(now ? { status: "live" as const, startedAt: startsAt } : {}),
    }).returning();
    await onOnlineClass(ctx, c, now ? "live" : "scheduled");
    await audit(ctx, "online_class.schedule", "online_class", c.id, { streamId: c.streamId, subjectId: c.subjectId, startsAt: c.startsAt });
    revalidatePath("/online-classes");
    if (now) redirect(`/online-classes/${c.id}`);
    return `“${title}” is on the schedule. The class and their parents have been told.`;
  });
}

async function hostOf(id: unknown) {
  const ctx = await requirePerm("learning.teach");
  const c = await findClass(ctx, z.uuid().parse(id));
  if (!c) throw new UserError("Lesson not found");
  if (c.hostId !== ctx.user.id && !(await canTeach(ctx, c.streamId, c.subjectId))) throw new Forbidden();
  return { ctx, c };
}

export async function cancelClass(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const { ctx, c } = await hostOf(fd.get("id"));
    if (c.status !== "scheduled") throw new UserError("Only a lesson that hasn't started can be cancelled.");
    await db.update(s.onlineClasses).set({ status: "cancelled" }).where(eq(s.onlineClasses.id, c.id));
    await onOnlineClass(ctx, c, "cancelled");
    await audit(ctx, "online_class.cancel", "online_class", c.id);
    revalidatePath("/online-classes");
    return "Cancelled. The class has been told.";
  });
}

export async function startClass(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const { ctx, c } = await hostOf(fd.get("id"));
    await assertFeature(ctx.school.id, "online_classes");
    if (c.status === "live") return "The lesson is already live.";
    if (!canStartNow(c)) throw new UserError("A lesson can be started from 15 minutes before its time until 3 hours after.");
    await db.update(s.onlineClasses).set({ status: "live", startedAt: new Date() }).where(and(eq(s.onlineClasses.id, c.id), eq(s.onlineClasses.status, "scheduled")));
    await onOnlineClass(ctx, c, "live");
    await audit(ctx, "online_class.start", "online_class", c.id);
    revalidatePath(`/online-classes/${c.id}`);
    revalidatePath("/online-classes");
    return "You're live. Students can join now.";
  });
}

export async function endClass(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const { ctx, c } = await hostOf(fd.get("id"));
    if (c.status !== "live") throw new UserError("This lesson isn't live.");
    const now = new Date();
    await db.update(s.onlineClasses).set({ status: "ended", endedAt: now }).where(eq(s.onlineClasses.id, c.id));
    await db.update(s.onlineClassParticipants).set({ leftAt: now, tracks: [], handUpAt: null, canSpeak: false }).where(eq(s.onlineClassParticipants.classId, c.id));
    await audit(ctx, "online_class.end", "online_class", c.id);
    revalidatePath(`/online-classes/${c.id}`);
    revalidatePath("/online-classes");
    return "Lesson ended. The attendance list is below.";
  });
}

/** Copies who attended into the day's register, only for students who have no mark for that day yet. */
export async function markRegister(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const { ctx, c } = await hostOf(fd.get("id"));
    if (!ctx.perms.has("attendance.mark")) throw new Forbidden("You can't mark the register.");
    if (c.status !== "ended") throw new UserError("End the lesson first.");
    const date = (c.startedAt ?? c.startsAt).toLocaleDateString("en-CA", { timeZone: "Africa/Kampala" });
    const kids = await studentsIn(c.streamId);
    if (!kids.length) throw new UserError("Nobody is enrolled in this class.");
    const seen = await db.select().from(s.onlineClassParticipants).where(and(eq(s.onlineClassParticipants.classId, c.id), inArray(s.onlineClassParticipants.studentId, kids)));
    const marked = new Set((await db.select({ id: s.attendance.studentId }).from(s.attendance).where(and(eq(s.attendance.date, date), inArray(s.attendance.studentId, kids)))).map((r) => r.id));
    const secs = new Map<string, number>();
    for (const p of seen) if (p.studentId) secs.set(p.studentId, (secs.get(p.studentId) ?? 0) + p.secondsIn);
    const rows = kids.filter((k) => !marked.has(k)).map((studentId) => ({
      schoolId: ctx.school.id, streamId: c.streamId, studentId, date, markedBy: ctx.user.id,
      status: (attendedEnough(secs.get(studentId) ?? 0, c.minutes) ? "present" : "absent") as "present" | "absent",
      note: `Online class: ${c.title}`,
    }));
    if (rows.length) await db.insert(s.attendance).values(rows).onConflictDoNothing();
    await audit(ctx, "online_class.register", "online_class", c.id, { date, added: rows.length });
    revalidatePath(`/online-classes/${c.id}`);
    return rows.length ? `Register for ${date}: ${rows.length} students marked from this lesson. Students already marked that day were left as they were.` : "Everyone already had a mark for that day, so nothing changed.";
  });
}
