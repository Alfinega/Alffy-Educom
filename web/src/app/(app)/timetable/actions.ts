"use server";
import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { slotSchema } from "@/lib/validation";
import { assertTermEditable } from "@/lib/queries";
import { autoSchedule, clashes, defaultTimetable } from "@/lib/timetable";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";

async function own(schoolId: string, table: "streams" | "subjects" | "memberships", id: string) {
  const t = s[table];
  const row = await db.select({ id: t.id }).from(t).where(and(eq(t.id, id), eq(t.schoolId, schoolId))).then((r) => r[0]);
  if (!row) throw new UserError("That item is not part of this school.");
}

export async function saveSlot(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("timetable.manage");
    const v = slotSchema.parse(Object.fromEntries(fd));
    await assertTermEditable(v.termId, ctx.school.id);
    await own(ctx.school.id, "streams", v.streamId);
    await own(ctx.school.id, "subjects", v.subjectId);
    if (v.teacherId) await own(ctx.school.id, "memberships", v.teacherId);
    const periods = (ctx.school.settings.timetable ?? defaultTimetable).periodsPerDay;
    if (v.period > periods) throw new UserError(`The school day has ${periods} periods.`);
    const existing = await db.select().from(s.timetableSlots).where(and(eq(s.timetableSlots.termId, v.termId), eq(s.timetableSlots.day, v.day), eq(s.timetableSlots.period, v.period)));
    const next = { id: v.id || undefined, streamId: v.streamId, teacherId: v.teacherId || null, room: v.room ?? null, day: v.day, period: v.period };
    // Replacing the class's own lesson in that cell is allowed; any other clash is not.
    const problems = clashes(existing.filter((x) => !(x.streamId === v.streamId && !v.id)), next);
    if (problems.length) throw new UserError(problems.join(" "));
    await db.insert(s.timetableSlots).values({ schoolId: ctx.school.id, termId: v.termId, streamId: v.streamId, subjectId: v.subjectId, teacherId: next.teacherId, day: v.day, period: v.period, room: next.room })
      .onConflictDoUpdate({ target: [s.timetableSlots.termId, s.timetableSlots.streamId, s.timetableSlots.day, s.timetableSlots.period], set: { subjectId: v.subjectId, teacherId: next.teacherId, room: next.room } });
    await audit(ctx, "timetable.save", "stream", v.streamId, { day: v.day, period: v.period });
    revalidatePath("/timetable");
    return "Lesson saved.";
  });
}

export async function deleteSlot(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("timetable.manage");
    const id = z.uuid().parse(fd.get("id"));
    const slot = await db.query.timetableSlots.findFirst({ where: and(eq(s.timetableSlots.id, id), eq(s.timetableSlots.schoolId, ctx.school.id)) });
    if (!slot) throw new UserError("Lesson not found");
    await assertTermEditable(slot.termId, ctx.school.id);
    await db.delete(s.timetableSlots).where(eq(s.timetableSlots.id, id));
    await audit(ctx, "timetable.delete", "stream", slot.streamId, { day: slot.day, period: slot.period });
    revalidatePath("/timetable");
    return "Lesson removed.";
  });
}

/** Fills a class's empty timetable from its teaching assignments. Lessons per week: core 5, elective 4, extra 2 (assumption). */
export async function autoFill(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("timetable.manage");
    const { termId, streamId } = z.object({ termId: z.uuid(), streamId: z.uuid() }).parse(Object.fromEntries(fd));
    await assertTermEditable(termId, ctx.school.id);
    await own(ctx.school.id, "streams", streamId);
    const mine = await db.select().from(s.timetableSlots).where(and(eq(s.timetableSlots.termId, termId), eq(s.timetableSlots.streamId, streamId)));
    if (mine.length) throw new UserError("This class already has lessons. Clear them first or edit by hand.");
    const stream = (await db.select({ stage: s.levels.stage }).from(s.streams).innerJoin(s.levels, eq(s.levels.id, s.streams.levelId)).where(eq(s.streams.id, streamId)))[0];
    const subjects = (await db.select().from(s.subjects).where(eq(s.subjects.schoolId, ctx.school.id)))
      .filter((x) => x.stages.length === 0 || x.stages.includes(stream.stage));
    const teachers = await db.select().from(s.teachingAssignments).where(eq(s.teachingAssignments.streamId, streamId));
    const per = { core: 5, elective: 4, extra: 2 } as const;
    const demands = subjects.map((x) => ({ subjectId: x.id, teacherId: teachers.find((t) => t.subjectId === x.id)?.membershipId ?? null, perWeek: per[x.category] }));
    const others = await db.select().from(s.timetableSlots).where(and(eq(s.timetableSlots.termId, termId), ne(s.timetableSlots.streamId, streamId)));
    const periods = (ctx.school.settings.timetable ?? defaultTimetable).periodsPerDay;
    const { placed, unplaced } = autoSchedule(others, streamId, demands, periods);
    if (placed.length) await db.insert(s.timetableSlots).values(placed.map((p) => ({ schoolId: ctx.school.id, termId, streamId, subjectId: p.subjectId, teacherId: p.teacherId, day: p.day, period: p.period })));
    await audit(ctx, "timetable.autofill", "stream", streamId, { placed: placed.length, unplaced });
    revalidatePath("/timetable");
    const names = new Map(subjects.map((x) => [x.id, x.code]));
    return `Placed ${placed.length} lessons with no clashes.` + (unplaced.length ? ` Could not place: ${unplaced.map((u) => `${names.get(u.subjectId)} ×${u.missing}`).join(", ")}.` : "");
  });
}
