import "server-only";
import { and, count, desc, eq, gte, inArray, isNotNull, max, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { Forbidden } from "./auth";
import { audit } from "./audit";
import { myEnrolment } from "./learning";
import { practiceQuestions } from "./games";
import { activeYear } from "./queries";
import { assignableClasses } from "./video-lessons";
import { kampalaDay, monthStart, monthlySolved, publicName, rankBoard, streak } from "./practice-rules";

/* Subject practice (C-EDU-118), shared by the lab pages and the developer API: points, a streak and a top ten for the solo
   practice from the school's question bank (lib/games.ts, which records each answer here through practice-record.ts).
   In the two practice tables "key" is the question bank item's id. */

const isAdmin = (ctx: Ctx) => ctx.perms.has("settings.manage");
const teaches = (ctx: Ctx) => ctx.perms.has("learning.teach");
const studies = (ctx: Ctx) => ctx.perms.has("learning.study");
function assertUse(ctx: Ctx) { if (!teaches(ctx) && !studies(ctx)) throw new Forbidden("Subject practice is for teachers and students."); }

const solvesOf = (ctx: Ctx) => db.select().from(s.practiceSolves).where(and(eq(s.practiceSolves.userId, ctx.user.id), eq(s.practiceSolves.schoolId, ctx.school.id))).orderBy(desc(s.practiceSolves.solvedAt));

/** The subjects the signed-in student can practise, with how many questions each has and how many they've had right. */
export async function practiceList(ctx: Ctx) {
  assertUse(ctx);
  if (!studies(ctx)) return [];
  const [subjects, solves] = await Promise.all([practiceQuestions(ctx), solvesOf(ctx)]);
  const right = new Set(solves.map((x) => x.key));
  return subjects.map((x) => ({ id: x.id, name: x.name, questions: x.questions.length, right: x.questions.filter((q) => right.has(q)).length }));
}

/** Points, streak and monthly chart for the signed-in student. */
export async function myProgress(ctx: Ctx, now = new Date()) {
  assertUse(ctx);
  const [solves, days, subjects] = await Promise.all([
    solvesOf(ctx),
    db.selectDistinct({ day: sql<string>`to_char(${s.practiceAttempts.createdAt} at time zone 'Africa/Kampala', 'YYYY-MM-DD')` }).from(s.practiceAttempts).where(and(eq(s.practiceAttempts.userId, ctx.user.id), eq(s.practiceAttempts.schoolId, ctx.school.id))),
    practiceQuestions(ctx),
  ]);
  const today = kampalaDay(now);
  return {
    points: solves.reduce((a, x) => a + x.points, 0), solved: solves.length, total: subjects.reduce((a, x) => a + x.questions.length, 0),
    streak: streak(days.map((d) => d.day), today), months: monthlySolved(solves, today),
  };
}

/** Students enrolled this year who have a sign-in, with their class. */
async function learners(ctx: Ctx, streamId?: string) {
  const year = await activeYear(ctx.school.id);
  if (!year) return [];
  return db.select({ userId: s.students.userId, first: s.students.firstName, last: s.students.lastName, streamId: s.enrolments.streamId, stream: s.streams.name, level: s.levels.name })
    .from(s.enrolments).innerJoin(s.students, eq(s.students.id, s.enrolments.studentId)).innerJoin(s.streams, eq(s.streams.id, s.enrolments.streamId)).innerJoin(s.levels, eq(s.levels.id, s.streams.levelId))
    .where(and(eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active"), eq(s.students.schoolId, ctx.school.id), isNotNull(s.students.userId), ...(streamId ? [eq(s.enrolments.streamId, streamId)] : [])));
}
const totals = (schoolId: string, ids: string[], since: Date | null) => ids.length ? db.select({
  id: s.practiceSolves.userId, points: sql<number>`sum(${s.practiceSolves.points})::int`, solved: count(), last: max(s.practiceSolves.solvedAt),
}).from(s.practiceSolves).where(and(eq(s.practiceSolves.schoolId, schoolId), inArray(s.practiceSolves.userId, ids), ...(since ? [gte(s.practiceSolves.solvedAt, since)] : []))).groupBy(s.practiceSolves.userId) : Promise.resolve([]);

export const boardOn = (ctx: Ctx) => ctx.school.settings.practice?.board !== false;
export type Scope = "class" | "school";
export type Period = "month" | "all";

/** The top ten of the student's class or school, and the student's own place. First name and one initial only, and only inside the school. */
export async function board(ctx: Ctx, scope: Scope, period: Period, now = new Date()) {
  assertUse(ctx);
  const on = boardOn(ctx);
  if (!on && !teaches(ctx)) return { on, rows: [], me: null, players: 0, scope, period };
  const mine = studies(ctx) ? await myEnrolment(ctx) : null;
  if (scope === "class" && !mine) return { on, rows: [], me: null, players: 0, scope, period };
  const people = await learners(ctx, scope === "class" ? mine!.streamId : undefined);
  const by = new Map(people.map((p) => [p.userId!, p]));
  const scores = await totals(ctx.school.id, [...by.keys()], period === "month" ? monthStart(kampalaDay(now)) : null);
  const ranked = rankBoard(scores.map((x) => ({ id: x.id, points: x.points, solved: x.solved, last: new Date(x.last ?? 0).getTime() })));
  const out = (r: (typeof ranked)[number]) => { const p = by.get(r.id)!; return { place: r.place, name: publicName(`${p.first} ${p.last}`), className: `${p.level} ${p.stream}`, points: r.points, solved: r.solved, me: r.id === ctx.user.id }; };
  const me = ranked.find((r) => r.id === ctx.user.id);
  return { on, rows: ranked.slice(0, 10).map(out), me: me ? out(me) : null, players: ranked.length, scope, period };
}

/** For a teacher: how each student of a class they teach is getting on, by full name. */
export async function classPractice(ctx: Ctx, streamId: string) {
  if (!teaches(ctx)) throw new Forbidden("Only teachers see a class's practice.");
  const cls = (await assignableClasses(ctx)).find((c) => c.id === streamId);
  if (!cls) throw new Forbidden("You can only see classes you teach.");
  const people = await learners(ctx, streamId);
  const ids = people.map((p) => p.userId!);
  const [scores, tries] = await Promise.all([
    totals(ctx.school.id, ids, null),
    ids.length ? db.select({ id: s.practiceAttempts.userId, n: count(), last: max(s.practiceAttempts.createdAt) }).from(s.practiceAttempts).where(and(eq(s.practiceAttempts.schoolId, ctx.school.id), inArray(s.practiceAttempts.userId, ids))).groupBy(s.practiceAttempts.userId) : Promise.resolve([]),
  ]);
  const sc = new Map(scores.map((x) => [x.id, x])), tr = new Map(tries.map((x) => [x.id, x]));
  const rows = people.map((p) => ({ userId: p.userId!, name: `${p.first} ${p.last}`, points: sc.get(p.userId!)?.points ?? 0, solved: sc.get(p.userId!)?.solved ?? 0, tries: tr.get(p.userId!)?.n ?? 0, lastAt: tr.get(p.userId!)?.last ?? null }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { id: cls.id, className: cls.name, rows, active: rows.filter((r) => r.tries > 0).length };
}

/** The school's admin shows or hides the leaderboard for students. Teachers always see it. */
export async function setBoard(ctx: Ctx, on: boolean) {
  if (!isAdmin(ctx)) throw new Forbidden("Only the school admin changes this.");
  await db.update(s.schools).set({ settings: sql`jsonb_set(${s.schools.settings}, '{practice}', ${JSON.stringify({ board: on })}::jsonb)` }).where(eq(s.schools.id, ctx.school.id));
  await audit(ctx, "practice.board", "school", ctx.school.id, { on });
}
