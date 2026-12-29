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
import { assertFeature } from "@/lib/safety";
import { onOnlineClass } from "@/lib/notify-events";
import { attendedEnough, audienceStudents, canStartNow, findClass, seatFor } from "@/lib/online-classes";
import type { FormState } from "@/components/action-form";
import { flag, formId, readField } from "@/lib/form";
import { cancelOnlineClass, scheduleOnlineClass } from "@/lib/online-class-admin";
import { deleteRecording } from "@/lib/lesson-recordings";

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
    const v = scheduleSchema.parse(Object.fromEntries(fd));
    const now = readField(fd, "now", flag);
    const { c, told } = await scheduleOnlineClass(ctx, {
      subjectId: v.subjectId || null, audience: v.audience, title: v.title, agenda: v.agenda, minutes: v.minutes,
      streamIds: z.array(z.uuid()).parse(fd.getAll("streams").map(String)), levelIds: z.array(z.uuid()).parse(fd.getAll("levels").map(String)),
      startsAt: now ? null : kampala(v.startsAt), waitingRoom: readField(fd, "waitingRoom", flag),
    });
    revalidatePath("/online-classes");
    revalidatePath("/portal");
    if (now) redirect(`/online-classes/${c.id}`);
    return c.audience === "staff" ? `Staff meeting “${c.title}” is on the schedule. All staff have been told.`
      : `“${c.title}” is on the schedule. ${told} students${c.audience === "school" ? ", their parents and all staff" : " and their parents"} have been told.`;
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
    const ctx = await requirePerm("learning.teach");
    await cancelOnlineClass(ctx, readField(fd, "id", formId));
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

/** Deletes a recording before its last day (C-EDU-125). */
export async function removeRecording(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("learning.teach");
    const c = await deleteRecording(ctx, readField(fd, "id", formId));
    revalidatePath(`/online-classes/${c.id}`);
    return "The recording has been deleted.";
  });
}
