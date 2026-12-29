import "server-only";
import { and, count, desc, eq, gt, gte, inArray, isNotNull, max, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { Forbidden } from "./auth";
import { audit } from "./audit";
import { UserError } from "./errors";
import { moderate } from "./moderation";
import { myEnrolment } from "./learning";
import { activeYear } from "./queries";
import { assignableClasses } from "./video-lessons";
import { STARTERS } from "./practice-starters";
import {
  MAX_CODE, POINTS, TRIES_A_MINUTE, challengeRefusal, isProgram, judge, kampalaDay, monthStart, monthlySolved, openCases, publicName, rankBoard, streak,
  type Case, type Challenge, type RunOutput,
} from "./practice-rules";

/* Coding practice (C-EDU-112), shared by the lab pages and the developer API. Students write Python or JavaScript, which
   runs in their own browser; the server holds the expected answers and gives the points. */

const isAdmin = (ctx: Ctx) => ctx.perms.has("settings.manage");
const teaches = (ctx: Ctx) => ctx.perms.has("learning.teach");
const studies = (ctx: Ctx) => ctx.perms.has("learning.study");
function assertUse(ctx: Ctx) { if (!teaches(ctx) && !studies(ctx)) throw new Forbidden("Coding practice is for teachers and students."); }

export type PracticeItem = Challenge & { key: string; own: boolean; live: boolean; createdBy: string | null };
const fromRow = (r: typeof s.practiceChallenges.$inferSelect): PracticeItem => ({
  key: r.id, slug: r.id, title: r.title, language: r.language, difficulty: r.difficulty, prompt: r.prompt, functionName: r.functionName, starterCode: r.starterCode,
  cases: r.cases, explanation: r.explanation, own: true, live: r.live, createdBy: r.createdBy,
});
const STARTER_ITEMS: PracticeItem[] = STARTERS.map((c) => ({ ...c, key: c.slug, own: false, live: true, createdBy: null }));

/** Everything this person may open: the starter set and the school's own challenges (hidden ones for teachers only). */
async function items(ctx: Ctx): Promise<PracticeItem[]> {
  const rows = await db.select().from(s.practiceChallenges).where(eq(s.practiceChallenges.schoolId, ctx.school.id)).orderBy(desc(s.practiceChallenges.createdAt)).limit(500);
  return [...rows.filter((r) => r.live || teaches(ctx)).map(fromRow), ...STARTER_ITEMS];
}
async function itemOf(ctx: Ctx, key: string): Promise<PracticeItem> {
  const starter = STARTER_ITEMS.find((c) => c.key === key);
  if (starter) return starter;
  const row = /^[0-9a-f-]{36}$/.test(key) ? await db.query.practiceChallenges.findFirst({ where: and(eq(s.practiceChallenges.id, key), eq(s.practiceChallenges.schoolId, ctx.school.id)) }) : undefined;
  if (!row || (!row.live && !teaches(ctx))) throw new UserError("That challenge isn't there any more.");
  return fromRow(row);
}
const mayEdit = (ctx: Ctx, c: PracticeItem) => c.own && teaches(ctx) && (c.createdBy === ctx.user.id || isAdmin(ctx));

export async function listChallenges(ctx: Ctx) {
  assertUse(ctx);
  const [all, solves, tries, tried, solvedBy] = await Promise.all([
    items(ctx),
    db.select().from(s.practiceSolves).where(and(eq(s.practiceSolves.userId, ctx.user.id), eq(s.practiceSolves.schoolId, ctx.school.id))),
    db.select({ key: s.practiceAttempts.key, n: count() }).from(s.practiceAttempts).where(and(eq(s.practiceAttempts.userId, ctx.user.id), eq(s.practiceAttempts.schoolId, ctx.school.id))).groupBy(s.practiceAttempts.key),
    db.select({ key: s.practiceAttempts.key, n: sql<number>`count(distinct ${s.practiceAttempts.userId})::int` }).from(s.practiceAttempts).where(eq(s.practiceAttempts.schoolId, ctx.school.id)).groupBy(s.practiceAttempts.key),
    db.select({ key: s.practiceSolves.key, n: count() }).from(s.practiceSolves).where(eq(s.practiceSolves.schoolId, ctx.school.id)).groupBy(s.practiceSolves.key),
  ]);
  const n = (rows: { key: string; n: number }[]) => new Map(rows.map((r) => [r.key, r.n]));
  const t = n(tries), tr = n(tried), so = n(solvedBy), mine = new Map(solves.map((x) => [x.key, x]));
  return all.map((c) => ({
    key: c.key, title: c.title, language: c.language, difficulty: c.difficulty, points: POINTS[c.difficulty], own: c.own, live: c.live, editable: mayEdit(ctx, c),
    solved: mine.has(c.key), tries: t.get(c.key) ?? 0, triedBy: tr.get(c.key) ?? 0, solvedBy: so.get(c.key) ?? 0,
  }));
}

export async function challengeView(ctx: Ctx, key: string) {
  assertUse(ctx);
  const c = await itemOf(ctx, key);
  const [solve, last] = await Promise.all([
    db.query.practiceSolves.findFirst({ where: and(eq(s.practiceSolves.userId, ctx.user.id), eq(s.practiceSolves.schoolId, ctx.school.id), eq(s.practiceSolves.key, c.key)) }),
    db.query.practiceAttempts.findFirst({ where: and(eq(s.practiceAttempts.userId, ctx.user.id), eq(s.practiceAttempts.schoolId, ctx.school.id), eq(s.practiceAttempts.key, c.key)), orderBy: desc(s.practiceAttempts.createdAt) }),
  ]);
  return {
    key: c.key, title: c.title, language: c.language, difficulty: c.difficulty, points: POINTS[c.difficulty], prompt: c.prompt, functionName: c.functionName, starterCode: c.starterCode,
    cases: openCases(c.cases), own: c.own, live: c.live, editable: mayEdit(ctx, c), solved: !!solve, lastCode: last?.code ?? null,
    explanation: solve || teaches(ctx) ? c.explanation : null, scored: studies(ctx),
  };
}

/** Checks an answer. The student's browser ran the code and sends what it gave for every check; the server compares. */
export async function submitAnswer(ctx: Ctx, key: string, v: { code: string; outputs: RunOutput[] }) {
  assertUse(ctx);
  const c = await itemOf(ctx, key);
  const code = v.code.slice(0, MAX_CODE);
  if (!code.trim()) throw new UserError("Write some code first.");
  const cases = judge(c.cases, v.outputs.slice(0, c.cases.length), isProgram(c));
  const correct = cases.every((x) => x.passed);
  // Teachers can try a challenge, but only students collect tries and points.
  if (!studies(ctx)) return { correct, cases, points: 0, already: false, explanation: correct ? c.explanation : null };
  const [{ n }] = await db.select({ n: count() }).from(s.practiceAttempts).where(and(eq(s.practiceAttempts.userId, ctx.user.id), gt(s.practiceAttempts.createdAt, new Date(Date.now() - 60_000))));
  if (n >= TRIES_A_MINUTE) throw new UserError("That's a lot of tries in one minute. Read the task again, then carry on.");
  await db.insert(s.practiceAttempts).values({ schoolId: ctx.school.id, userId: ctx.user.id, key: c.key, correct, code });
  if (!correct) return { correct, cases, points: 0, already: false, explanation: null };
  // The primary key makes a second correct answer, or two at once, count only the first time.
  const won = await db.insert(s.practiceSolves).values({ schoolId: ctx.school.id, userId: ctx.user.id, key: c.key, points: POINTS[c.difficulty] }).onConflictDoNothing().returning({ points: s.practiceSolves.points });
  return { correct, cases, points: won[0]?.points ?? 0, already: !won.length, explanation: c.explanation };
}

/** Points, streak, monthly chart and what was solved last, for the signed-in student. */
export async function myProgress(ctx: Ctx, now = new Date()) {
  assertUse(ctx);
  const [solves, days, all] = await Promise.all([
    db.select().from(s.practiceSolves).where(and(eq(s.practiceSolves.userId, ctx.user.id), eq(s.practiceSolves.schoolId, ctx.school.id))).orderBy(desc(s.practiceSolves.solvedAt)),
    db.selectDistinct({ day: sql<string>`to_char(${s.practiceAttempts.createdAt} at time zone 'Africa/Kampala', 'YYYY-MM-DD')` }).from(s.practiceAttempts).where(and(eq(s.practiceAttempts.userId, ctx.user.id), eq(s.practiceAttempts.schoolId, ctx.school.id))),
    items(ctx),
  ]);
  const today = kampalaDay(now), title = new Map(all.map((c) => [c.key, c.title]));
  return {
    points: solves.reduce((a, x) => a + x.points, 0), solved: solves.length, total: all.filter((c) => c.live).length,
    streak: streak(days.map((d) => d.day), today), months: monthlySolved(solves, today),
    recent: solves.slice(0, 5).map((x) => ({ key: x.key, title: title.get(x.key) ?? "", points: x.points, solvedAt: x.solvedAt })),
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

export type NewChallenge = { title: string; language: string; difficulty: string; prompt: string; functionName: string; starterCode: string; explanation: string; cases: Case[] };
export async function createChallenge(ctx: Ctx, v: NewChallenge) {
  if (!teaches(ctx)) throw new Forbidden("Only teachers add challenges.");
  const bad = challengeRefusal(v);
  if (bad) throw new UserError(bad);
  if (v.explanation.length > 2000) throw new UserError("Keep the explanation under 2,000 characters.");
  const [row] = await db.insert(s.practiceChallenges).values({
    schoolId: ctx.school.id, title: await moderate(ctx, "practice challenge", v.title.trim()), prompt: await moderate(ctx, "practice challenge", v.prompt.trim()),
    language: v.language as "python", difficulty: v.difficulty as "easy", functionName: v.functionName, starterCode: v.starterCode, cases: v.cases,
    explanation: v.explanation.trim() ? await moderate(ctx, "practice challenge", v.explanation.trim()) : "", createdBy: ctx.user.id,
  }).returning({ id: s.practiceChallenges.id });
  await audit(ctx, "practice.create", "practice_challenge", row.id, { language: v.language, difficulty: v.difficulty, checks: v.cases.length });
  return row.id;
}

/** Hides a school's own challenge from students, or shows it again. Points already earned stay. */
export async function setChallengeLive(ctx: Ctx, key: string, live: boolean) {
  const c = await itemOf(ctx, key);
  if (!mayEdit(ctx, c)) throw new Forbidden("Only the teacher who added it, or an admin, changes this challenge.");
  await db.update(s.practiceChallenges).set({ live }).where(and(eq(s.practiceChallenges.id, c.key), eq(s.practiceChallenges.schoolId, ctx.school.id)));
  await audit(ctx, live ? "practice.show" : "practice.hide", "practice_challenge", c.key);
}

/** The school's admin shows or hides the leaderboard for students. Teachers always see it. */
export async function setBoard(ctx: Ctx, on: boolean) {
  if (!isAdmin(ctx)) throw new Forbidden("Only the school admin changes this.");
  await db.update(s.schools).set({ settings: sql`jsonb_set(${s.schools.settings}, '{practice}', ${JSON.stringify({ board: on })}::jsonb)` }).where(eq(s.schools.id, ctx.school.id));
  await audit(ctx, "practice.board", "school", ctx.school.id, { on });
}
