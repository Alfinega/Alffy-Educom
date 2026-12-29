import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { audit } from "./audit";
import { Forbidden, type Ctx } from "./auth";
import { UserError } from "./errors";
import { upperLevelIds } from "./gradebook";
import { takesSubject } from "./lsc-scores";
import { activeYear, myStudents, streamLabel, streamsOf, todayUG } from "./queries";
import { canEnterGrades, gradableScope } from "./scope";
import { subjectOffered } from "./onboarding-plan";
import { lessonRefusal, summarise, topicState } from "./topic-progress-rules";

/* Topic progress (C-EDU-117), shared by the pages and the developer API. Teachers record which topic of the school's own
   syllabus a lesson covered; a class's progress in a subject is the share of its topics that are covered this school year.
   Staff see the classes and subjects they may enter marks for, students their own class, parents their children's. */

const UUID = /^[0-9a-f-]{36}$/i;
const L = s.topicLessons, T = s.curriculumTopics;
type Stream = Awaited<ReturnType<typeof streamsOf>>[number];
type Subject = typeof s.subjects.$inferSelect;
export type SubjectProgress = { classId: string; className: string; subjectId: string; subject: string; levelId: string; topics: number; covered: number; started: number; percent: number };
export type LearnerProgress = { studentId: string; name: string; className: string; subjects: SubjectProgress[] };

const staff = (ctx: Ctx) => ctx.perms.has("grades.enter") || ctx.perms.has("settings.manage");
export const maySee = (ctx: Ctx) => staff(ctx) || ctx.perms.has("learning.study") || ctx.perms.has("portal");
function assertSee(ctx: Ctx) { if (!maySee(ctx)) throw new Forbidden("Topic progress is for the school's teachers, students and parents."); }

/** The class and subject pairs this member of staff may see. null = every one. */
async function staffScope(ctx: Ctx) {
  if (!staff(ctx)) return { departments: [] as string[], pairs: [] as { streamId: string; subjectId: string }[] };
  return ctx.perms.has("settings.manage") ? null : gradableScope(ctx);
}

/** The people this account may look at as a family: the student themself, or a parent's children, enrolled this year. */
async function learnersOf(ctx: Ctx, yearId: string) {
  if (!ctx.perms.has("learning.study") && !ctx.perms.has("portal")) return [];
  const mine = (await myStudents(ctx.school.id, ctx.user.id)).filter((x) => !x.deletedAt);
  if (!mine.length) return [];
  const ids = mine.map((x) => x.id);
  const [enrolled, picks] = await Promise.all([
    db.select({ studentId: s.enrolments.studentId, streamId: s.enrolments.streamId }).from(s.enrolments).where(and(inArray(s.enrolments.studentId, ids), eq(s.enrolments.yearId, yearId), eq(s.enrolments.status, "active"))),
    db.select({ studentId: s.studentElectives.studentId, subjectId: s.studentElectives.subjectId }).from(s.studentElectives).where(inArray(s.studentElectives.studentId, ids)),
  ]);
  return enrolled.map((e) => { const st = mine.find((x) => x.id === e.studentId)!; return { studentId: st.id, name: `${st.firstName} ${st.lastName}`, streamId: e.streamId, chosen: new Set(picks.filter((p) => p.studentId === st.id).map((p) => p.subjectId)) }; });
}

async function countsFor(schoolId: string, yearId: string, streams: Stream[]) {
  if (!streams.length) return () => [];
  const [topics, lessons] = await Promise.all([
    db.select({ id: T.id, subjectId: T.subjectId, levelId: T.levelId }).from(T).where(and(eq(T.schoolId, schoolId), inArray(T.levelId, [...new Set(streams.map((x) => x.levelId))]))),
    db.select({ streamId: L.streamId, topicId: L.topicId, finished: L.finished }).from(L).where(and(eq(L.schoolId, schoolId), eq(L.yearId, yearId), inArray(L.streamId, streams.map((x) => x.id)))),
  ]);
  const byLevel = Map.groupBy(topics, (x) => `${x.levelId}|${x.subjectId}`), byClass = Map.groupBy(lessons, (x) => `${x.streamId}|${x.topicId}`);
  return (stream: Stream, subjectId: string) => (byLevel.get(`${stream.levelId}|${subjectId}`) ?? []).map((x) => topicState(byClass.get(`${stream.id}|${x.id}`) ?? []));
}

/** Every class and subject the person may see, with how far each is. A teacher's own pairs show even before topics are loaded. */
export async function listProgress(ctx: Ctx, only: { streamId?: string } = {}): Promise<{ teaching: SubjectProgress[]; learners: LearnerProgress[] }> {
  assertSee(ctx);
  const year = await activeYear(ctx.school.id);
  if (!year) return { teaching: [], learners: [] };
  const [allStreams, subjects, scope, people, upper] = await Promise.all([
    streamsOf(ctx.school.id), db.select().from(s.subjects).where(eq(s.subjects.schoolId, ctx.school.id)).orderBy(asc(s.subjects.name)),
    staffScope(ctx), learnersOf(ctx, year.id), upperLevelIds(ctx.school.id),
  ]);
  const streams = allStreams.filter((x) => !only.streamId || x.id === only.streamId);
  const teaches = (st: Stream, sub: Subject) => !!scope?.pairs.some((p) => p.streamId === st.id && p.subjectId === sub.id);
  const needed = streams.filter((st) => !scope || scope.departments.length > 0 || scope.pairs.some((p) => p.streamId === st.id) || people.some((p) => p.streamId === st.id));
  const states = await countsFor(ctx.school.id, year.id, needed);
  const row = (st: Stream, sub: Subject): SubjectProgress => ({ classId: st.id, className: streamLabel(st), subjectId: sub.id, subject: sub.name, levelId: st.levelId, ...summarise(states(st, sub.id)) });
  const teaching = needed.flatMap((st) => subjects.filter((sub) => !scope || scope.departments.includes(sub.department) || teaches(st, sub)).map((sub) => ({ sub, r: row(st, sub) })).filter(({ sub, r }) => r.topics > 0 || teaches(st, sub)).map((x) => x.r));
  const learners = people.flatMap((p) => {
    const st = needed.find((x) => x.id === p.streamId);
    return st ? [{ studentId: p.studentId, name: p.name, className: streamLabel(st), subjects: subjects.filter((sub) => takesSubject(sub, upper.has(st.levelId), p.chosen)).map((sub) => row(st, sub)).filter((r) => r.topics > 0) }] : [];
  });
  return { teaching, learners };
}

/** One class and subject, topic by topic. null when it isn't there or isn't the person's to see. */
export async function subjectProgress(ctx: Ctx, streamId: string, subjectId: string) {
  assertSee(ctx);
  if (!UUID.test(streamId) || !UUID.test(subjectId)) return null;
  const [year, streams, subject] = await Promise.all([
    activeYear(ctx.school.id), streamsOf(ctx.school.id), db.query.subjects.findFirst({ where: and(eq(s.subjects.id, subjectId), eq(s.subjects.schoolId, ctx.school.id)) }),
  ]);
  const stream = streams.find((x) => x.id === streamId);
  if (!year || !stream || !subject) return null;
  const enters = ctx.perms.has("grades.enter") && await canEnterGrades(ctx, stream.id, subject.id);
  const asStaff = enters || ctx.perms.has("settings.manage");
  if (!asStaff) {
    const [people, upper] = await Promise.all([learnersOf(ctx, year.id), upperLevelIds(ctx.school.id)]);
    if (!people.some((p) => p.streamId === stream.id && takesSubject(subject, upper.has(stream.levelId), p.chosen))) return null;
  }
  const topics = await db.select().from(T).where(and(eq(T.schoolId, ctx.school.id), eq(T.subjectId, subject.id), eq(T.levelId, stream.levelId))).orderBy(asc(T.term), asc(T.sortOrder), asc(T.title));
  const lessons = topics.length ? await db.select({ id: L.id, topicId: L.topicId, taughtOn: L.taughtOn, note: L.note, finished: L.finished, by: s.users.name }).from(L).leftJoin(s.users, eq(s.users.id, L.recordedBy))
    .where(and(eq(L.yearId, year.id), eq(L.streamId, stream.id), inArray(L.topicId, topics.map((x) => x.id)))).orderBy(asc(L.taughtOn)) : [];
  const rows = topics.map((x) => {
    const own = lessons.filter((l) => l.topicId === x.id);
    return { id: x.id, term: x.term, theme: x.theme, title: x.title, competency: x.competency, periods: x.periods, state: topicState(own), lessons: own.map((l) => ({ id: l.id, taughtOn: l.taughtOn, note: l.note, finished: l.finished, by: asStaff ? l.by : null })) };
  });
  const progress: SubjectProgress = { classId: stream.id, className: streamLabel(stream), subjectId: subject.id, subject: subject.name, levelId: stream.levelId, ...summarise(rows.map((x) => x.state)) };
  return { progress, topics: rows, asStaff, canRecord: enters && !ctx.readOnly && offered(subject, stream), year: { startsOn: year.startsOn, endsOn: year.endsOn } };
}
const offered = (subject: Subject, stream: Stream) => subjectOffered(subject.stages) && (!subject.stages.length || subject.stages.includes(stream.stage));

async function mayRecord(ctx: Ctx, streamId: string, topicId: string) {
  if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
  if (!ctx.perms.has("grades.enter")) throw new Forbidden("Only teachers record what a lesson covered.");
  const [topic, [stream]] = await Promise.all([
    UUID.test(topicId) ? db.query.curriculumTopics.findFirst({ where: and(eq(T.id, topicId), eq(T.schoolId, ctx.school.id)) }) : undefined,
    UUID.test(streamId) ? db.select({ id: s.streams.id, levelId: s.streams.levelId }).from(s.streams).where(and(eq(s.streams.id, streamId), eq(s.streams.schoolId, ctx.school.id))) : [],
  ]);
  if (!topic || !stream || topic.levelId !== stream.levelId) throw new UserError("That topic isn't in this class's syllabus.");
  if (!(await canEnterGrades(ctx, stream.id, topic.subjectId))) throw new Forbidden("You can only record lessons for your own classes and subjects.");
  return { topic, stream };
}

/** A teacher records what a lesson covered. The same class, topic and day again changes that record. */
export async function recordLesson(ctx: Ctx, v: { streamId: string; topicId: string; taughtOn: string; note: string; finished: boolean }) {
  const { topic, stream } = await mayRecord(ctx, v.streamId, v.topicId);
  const year = await activeYear(ctx.school.id);
  if (!year) throw new UserError("Your school has no current school year yet. An admin can set one in Settings.");
  const note = v.note.trim(), bad = lessonRefusal({ taughtOn: v.taughtOn, note }, year, todayUG());
  if (bad) throw new UserError(bad);
  const [row] = await db.insert(L).values({ schoolId: ctx.school.id, yearId: year.id, streamId: stream.id, topicId: topic.id, taughtOn: v.taughtOn, note, finished: v.finished, recordedBy: ctx.user.id })
    .onConflictDoUpdate({ target: [L.yearId, L.streamId, L.topicId, L.taughtOn], set: { note, finished: v.finished, recordedBy: ctx.user.id } }).returning({ id: L.id });
  await audit(ctx, "topic.lesson", "topic_lesson", row.id, { topic: topic.title, taughtOn: v.taughtOn, finished: v.finished });
  return { id: row.id, streamId: stream.id, subjectId: topic.subjectId };
}

export async function removeLesson(ctx: Ctx, id: string) {
  const row = UUID.test(id) ? await db.query.topicLessons.findFirst({ where: and(eq(L.id, id), eq(L.schoolId, ctx.school.id)) }) : undefined;
  if (!row) throw new UserError("That lesson isn't there any more.");
  const { topic } = await mayRecord(ctx, row.streamId, row.topicId);
  await db.delete(L).where(eq(L.id, row.id));
  await audit(ctx, "topic.lesson.remove", "topic_lesson", row.id, { topic: topic.title, taughtOn: row.taughtOn, finished: row.finished, note: row.note });
  return { streamId: row.streamId, subjectId: topic.subjectId };
}
