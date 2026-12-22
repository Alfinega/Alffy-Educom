import "server-only";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { Forbidden, type Ctx } from "./auth";
import { UserError } from "./errors";
import { activeYear, currentTerm, streamLabel, todayUG } from "./queries";
import { studentOf } from "./wallet";
import { eventScope } from "./school-events";
import { eventVisible, fromKampala, addDays } from "./events";
import { todoProblem } from "./qr-attendance-rules";

export type Lesson = { id: string; day: number; period: number; subject: string; code: string; where: string; room: string | null };

/** This term's lessons for the person: the ones they teach, or their own class's if they are a student. */
export async function myLessons(ctx: Ctx): Promise<Lesson[]> {
  const term = await currentTerm(ctx.school.id);
  if (!term) return [];
  const teach = ctx.memberships.filter((m) => m.schoolId === ctx.school.id && (m.role === "staff" || m.role === "hod" || m.role === "institution_admin")).map((m) => m.id);
  let where;
  if (teach.length) where = and(eq(s.timetableSlots.termId, term.id), inArray(s.timetableSlots.teacherId, teach));
  else {
    const st = await studentOf(ctx.user.id, ctx.school.id);
    const year = await activeYear(ctx.school.id);
    if (!st || !year) return [];
    const en = await db.query.enrolments.findFirst({ where: and(eq(s.enrolments.studentId, st.id), eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active")) });
    if (!en) return [];
    where = and(eq(s.timetableSlots.termId, term.id), eq(s.timetableSlots.streamId, en.streamId));
  }
  const rows = await db.select({ slot: s.timetableSlots, subj: s.subjects, stream: s.streams.name, level: s.levels.name }).from(s.timetableSlots)
    .innerJoin(s.subjects, eq(s.subjects.id, s.timetableSlots.subjectId))
    .innerJoin(s.streams, eq(s.streams.id, s.timetableSlots.streamId))
    .innerJoin(s.levels, eq(s.levels.id, s.streams.levelId))
    .where(where).orderBy(asc(s.timetableSlots.day), asc(s.timetableSlots.period));
  return rows.map((r) => ({ id: r.slot.id, day: r.slot.day, period: r.slot.period, subject: r.subj.name, code: r.subj.code, where: streamLabel({ level: r.level, name: r.stream }), room: r.slot.room }));
}

/** Events in the next 90 days that this person can see and could hang a to-do on. */
export async function eventsForTodos(ctx: Ctx) {
  const scope = await eventScope(ctx);
  const today = todayUG();
  const rows = await db.select().from(s.schoolEvents)
    .where(and(eq(s.schoolEvents.schoolId, ctx.school.id), isNull(s.schoolEvents.cancelledAt), gte(s.schoolEvents.startsAt, fromKampala(addDays(today, -1)))))
    .orderBy(asc(s.schoolEvents.startsAt)).limit(300);
  const end = fromKampala(addDays(today, 90));
  return rows.filter((e) => e.startsAt <= end && eventVisible(e, scope));
}

export async function myTodos(ctx: Ctx) {
  return db.select().from(s.todos).where(and(eq(s.todos.userId, ctx.user.id), eq(s.todos.schoolId, ctx.school.id)))
    .orderBy(asc(s.todos.dueOn), desc(s.todos.createdAt)).limit(500);
}

/** Open to-dos sitting on any of these lessons, for the timetable. */
export async function openTodosOnSlots(ctx: Ctx, slotIds: string[]) {
  if (!slotIds.length) return [];
  return db.select().from(s.todos).where(and(eq(s.todos.userId, ctx.user.id), eq(s.todos.schoolId, ctx.school.id), isNull(s.todos.doneAt), inArray(s.todos.slotId, slotIds)));
}

/** Open to-dos, for the calendar (by due date, or on an event). */
export async function openTodosForCalendar(ctx: Ctx) {
  return db.select().from(s.todos).where(and(eq(s.todos.userId, ctx.user.id), eq(s.todos.schoolId, ctx.school.id), isNull(s.todos.doneAt)));
}

export type TodoInput = { title: string; notes: string; dueOn: string | null; slotId: string | null; eventId: string | null };

async function checkLinks(ctx: Ctx, v: TodoInput) {
  const problem = todoProblem(v);
  if (problem) throw new UserError(problem);
  if (v.slotId && !(await myLessons(ctx)).some((l) => l.id === v.slotId)) throw new UserError("That lesson isn't on your timetable this term.");
  if (v.eventId && !(await eventsForTodos(ctx)).some((e) => e.id === v.eventId)) throw new UserError("That event isn't one you can see in the next 90 days.");
}

export async function addTodo(ctx: Ctx, v: TodoInput) {
  if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
  await checkLinks(ctx, v);
  const open = await db.$count(s.todos, and(eq(s.todos.userId, ctx.user.id), eq(s.todos.schoolId, ctx.school.id), isNull(s.todos.doneAt)));
  if (open >= 300) throw new UserError("You have 300 open to-dos. Tick some off or delete some first.");
  await db.insert(s.todos).values({ schoolId: ctx.school.id, userId: ctx.user.id, title: v.title.trim(), notes: v.notes.trim(), dueOn: v.dueOn, slotId: v.slotId, eventId: v.eventId });
}

async function own(ctx: Ctx, id: string) {
  const t = await db.query.todos.findFirst({ where: and(eq(s.todos.id, id), eq(s.todos.userId, ctx.user.id), eq(s.todos.schoolId, ctx.school.id)) });
  if (!t) throw new UserError("That to-do wasn't found.");
  return t;
}

export async function updateTodo(ctx: Ctx, id: string, v: TodoInput) {
  if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
  const t = await own(ctx, id);
  // Links that were valid when made stay allowed (a past event, last term's lesson); new ones are checked.
  await checkLinks(ctx, { ...v, slotId: v.slotId === t.slotId ? null : v.slotId, eventId: v.eventId === t.eventId ? null : v.eventId });
  await db.update(s.todos).set({ title: v.title.trim(), notes: v.notes.trim(), dueOn: v.dueOn, slotId: v.slotId, eventId: v.eventId }).where(eq(s.todos.id, t.id));
}

export async function setTodoDone(ctx: Ctx, id: string, done: boolean) {
  if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
  const t = await own(ctx, id);
  await db.update(s.todos).set({ doneAt: done ? new Date() : null }).where(eq(s.todos.id, t.id));
}

export async function deleteTodo(ctx: Ctx, id: string) {
  if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
  const t = await own(ctx, id);
  await db.delete(s.todos).where(eq(s.todos.id, t.id));
}

/** Clears ticked-off to-dos 30 days after they were ticked (the daily job). */
export async function pruneDoneTodos() {
  const r = await db.delete(s.todos).where(and(isNotNull(s.todos.doneAt), lt(s.todos.doneAt, new Date(Date.now() - 30 * 86400_000)))).returning({ id: s.todos.id });
  return r.length;
}
