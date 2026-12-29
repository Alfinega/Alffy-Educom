import "server-only";
import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { Forbidden } from "./auth";
import { audit } from "./audit";
import { UserError } from "./errors";
import { bankSubjects } from "./question-bank";
import { canTeach, myEnrolment, teachOptions } from "./learning";
import { members } from "./people";
import { recordPractice } from "./practice-record";
import {
  PRACTICE_QUESTIONS, GAME_MIN_QUESTIONS, afterStep, answerRefusal, createRefusal, gameCode, joinRefusal, leaderboard, pickQuestions, playable, points, stepRefusal,
  type Status, type Step,
} from "./game-rules";

/* Learning lab games (C-EDU-081), shared by the lab pages, the polling route and the developer API. */

type Session = typeof s.gameSessions.$inferSelect;

async function bankMcq(schoolId: string, subjectId: string, levelId: string | null, topic: string | null) {
  const where = [eq(s.questionBankItems.schoolId, schoolId), eq(s.questionBankItems.subjectId, subjectId), eq(s.questionBankItems.kind, "mcq")];
  if (levelId) where.push(or(eq(s.questionBankItems.levelId, levelId), isNull(s.questionBankItems.levelId))!);
  const rows = await db.select().from(s.questionBankItems).where(and(...where)).limit(2000);
  const t = topic?.trim().toLowerCase();
  return t ? rows.filter((r) => (r.topic ?? "").toLowerCase().includes(t)) : rows;
}

const levelOf = async (streamId: string) => (await db.query.streams.findFirst({ where: eq(s.streams.id, streamId), columns: { levelId: true } }))?.levelId ?? null;

export async function createGame(ctx: Ctx, v: { subjectId: string; streamId?: string | null; topic?: string | null; count: number; seconds: number; title?: string | null }) {
  if (!ctx.perms.has("learning.teach")) throw new Forbidden("Only teachers host games.");
  const subject = await db.query.subjects.findFirst({ where: and(eq(s.subjects.id, v.subjectId), eq(s.subjects.schoolId, ctx.school.id)) });
  if (!subject) throw new UserError("Subject not found.");
  let levelId: string | null = null;
  if (v.streamId) {
    const stream = await db.query.streams.findFirst({ where: and(eq(s.streams.id, v.streamId), eq(s.streams.schoolId, ctx.school.id)) });
    if (!stream) throw new UserError("Class not found.");
    if (!(await canTeach(ctx, stream.id, subject.id))) throw new Forbidden("You can only host games for classes and subjects you teach.");
    levelId = stream.levelId;
  } else {
    const mine = await bankSubjects(ctx);
    if (mine && !mine.includes(subject.id)) throw new Forbidden("You can only host games for subjects you teach.");
  }
  const items = await bankMcq(ctx.school.id, subject.id, levelId, v.topic ?? null);
  const refusal = createRefusal({ count: v.count, seconds: v.seconds, available: playable(items).length });
  if (refusal) throw new UserError(refusal);
  const picked = pickQuestions(items, v.count);
  const title = v.title?.trim() || `${subject.name} quiz`;
  for (let tries = 0; ; tries++) {
    try {
      const [g] = await db.insert(s.gameSessions).values({
        schoolId: ctx.school.id, hostId: ctx.user.id, mode: "live", title: title.slice(0, 80), subjectId: subject.id, streamId: v.streamId ?? null,
        code: gameCode(), status: "lobby", questions: picked, seconds: v.seconds,
      }).returning();
      await audit(ctx, "game.create", "game", g.id, { subject: subject.name, stream: v.streamId ?? null, questions: picked.length, seconds: v.seconds });
      return g;
    } catch (e) {
      if (tries < 5 && String((e as { cause?: { code?: string } }).cause?.code ?? (e as { code?: string }).code) === "23505") continue;
      throw e;
    }
  }
}

/** Solo practice for a student: up to ten questions from the bank for their class level, with the answer shown after each. */
export async function startPractice(ctx: Ctx, subjectId: string) {
  if (!ctx.perms.has("learning.study")) throw new Forbidden("Practice games are for students.");
  const en = await myEnrolment(ctx);
  if (!en) throw new UserError("You aren't in a class this year, so there is nothing to practise yet.");
  const subject = await db.query.subjects.findFirst({ where: and(eq(s.subjects.id, subjectId), eq(s.subjects.schoolId, ctx.school.id)) });
  if (!subject) throw new UserError("Subject not found.");
  // Questions they haven't had right yet come first (C-EDU-118).
  const [items, solved] = await Promise.all([bankMcq(ctx.school.id, subject.id, await levelOf(en.streamId), null), db.select({ key: s.practiceSolves.key }).from(s.practiceSolves).where(and(eq(s.practiceSolves.userId, ctx.user.id), eq(s.practiceSolves.schoolId, ctx.school.id)))]);
  const right = new Set(solved.map((x) => x.key));
  const fresh = pickQuestions(items.filter((x) => !right.has(x.id)), PRACTICE_QUESTIONS);
  const picked = [...fresh, ...pickQuestions(items.filter((x) => right.has(x.id)), PRACTICE_QUESTIONS - fresh.length)];
  if (picked.length < GAME_MIN_QUESTIONS) throw new UserError(`There aren't enough ${subject.name} questions for your class yet. Your teachers add them to the question bank.`);
  return db.transaction(async (tx) => {
    const [g] = await tx.insert(s.gameSessions).values({
      schoolId: ctx.school.id, hostId: ctx.user.id, mode: "practice", title: `${subject.name} practice`, subjectId: subject.id, streamId: en.streamId,
      status: "question", questions: picked, seconds: 0, questionAt: new Date(),
    }).returning();
    await tx.insert(s.gamePlayers).values({ sessionId: g.id, userId: ctx.user.id });
    return g;
  });
}

export async function joinGame(ctx: Ctx, code: string) {
  const g = await db.query.gameSessions.findFirst({ where: and(eq(s.gameSessions.schoolId, ctx.school.id), eq(s.gameSessions.code, code.trim())) });
  if (!g || g.mode !== "live") throw new UserError("No game is open with that code.");
  const en = ctx.perms.has("learning.study") ? await myEnrolment(ctx) : null;
  const refusal = joinRefusal({ status: g.status, isStudent: ctx.perms.has("learning.study"), inClass: !g.streamId || en?.streamId === g.streamId, hostIsMe: g.hostId === ctx.user.id });
  if (refusal) throw new UserError(refusal);
  await db.insert(s.gamePlayers).values({ sessionId: g.id, userId: ctx.user.id }).onConflictDoNothing();
  return g;
}

async function sessionIn(ctx: Ctx, id: string) {
  const g = await db.query.gameSessions.findFirst({ where: and(eq(s.gameSessions.id, id), eq(s.gameSessions.schoolId, ctx.school.id)) });
  if (!g) throw new UserError("Game not found.");
  return g;
}

/** What one person may see of a game right now. The host sees the code, everyone's answers and the full table. */
export async function gameView(ctx: Ctx, id: string, now = new Date()) {
  const g = await sessionIn(ctx, id);
  const host = g.hostId === ctx.user.id && g.mode === "live";
  const players = await db.select().from(s.gamePlayers).where(eq(s.gamePlayers.sessionId, g.id));
  const me = players.find((p) => p.userId === ctx.user.id);
  if (!host && !me) throw new Forbidden("Join the game with its code first.");
  const names = await members(ctx.school.id, players.map((p) => p.userId));
  const board = leaderboard(players.map((p) => ({ playerId: p.id, userId: p.userId, name: names.get(p.userId)?.name ?? "Player", score: p.score })));
  const total = g.questions.length;
  const q = g.status === "question" || g.status === "reveal" ? g.questions[g.current] : null;
  const answers = q ? await db.select().from(s.gameAnswers).where(and(eq(s.gameAnswers.sessionId, g.id), eq(s.gameAnswers.index, g.current))) : [];
  const mine = me ? answers.find((a) => a.playerId === me.id) : undefined;
  const showAnswer = g.status === "reveal" || (g.mode === "practice" && !!mine);
  const elapsed = g.questionAt ? now.getTime() - g.questionAt.getTime() : 0;
  return {
    id: g.id, title: g.title, mode: g.mode, status: g.status as Status, subjectId: g.subjectId, streamId: g.streamId,
    code: host && g.status !== "finished" ? g.code : null, host,
    index: g.current, total, seconds: g.seconds,
    timeLeftMs: g.mode === "live" && g.status === "question" ? Math.max(0, g.seconds * 1000 - elapsed) : null,
    question: q ? { prompt: q.prompt, options: q.options, answer: showAnswer ? q.answer : null } : null,
    answered: answers.length, players: players.length,
    counts: host && g.status === "reveal" && q ? q.options.map((_, i) => answers.filter((a) => a.choice === i).length) : null,
    me: me ? { score: me.score, rank: board.find((b) => b.playerId === me.id)?.rank ?? null, choice: mine?.choice ?? null, correct: mine?.correct ?? null, points: mine?.points ?? null } : null,
    leaderboard: host || g.status === "reveal" || g.status === "finished" ? board.slice(0, host ? 100 : 10).map((b) => ({ name: b.name, score: b.score, rank: b.rank })) : [],
    createdAt: g.createdAt, finishedAt: g.finishedAt,
  };
}

export async function stepGame(ctx: Ctx, id: string, step: Step) {
  return db.transaction(async (tx) => {
    const [g] = await tx.select().from(s.gameSessions).where(and(eq(s.gameSessions.id, id), eq(s.gameSessions.schoolId, ctx.school.id))).for("update");
    if (!g) throw new UserError("Game not found.");
    if (g.hostId !== ctx.user.id || g.mode !== "live") throw new Forbidden("Only the teacher hosting this game can move it on.");
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(s.gamePlayers).where(eq(s.gamePlayers.sessionId, g.id));
    const refusal = stepRefusal(g.status, step, n);
    if (refusal) throw new UserError(refusal);
    const next = afterStep(g.status, step, g.current, g.questions.length);
    const [row] = await tx.update(s.gameSessions).set({
      status: next.status, current: next.current,
      ...(next.status === "question" ? { questionAt: new Date() } : {}),
      ...(next.status === "finished" ? { code: null, finishedAt: new Date() } : {}),
    }).where(eq(s.gameSessions.id, g.id)).returning();
    if (step === "start" || next.status === "finished") await audit(ctx, next.status === "finished" ? "game.finish" : "game.start", "game", g.id, { players: n, questions: g.questions.length, reached: next.current + 1 }, tx);
    return row;
  });
}

export async function answerGame(ctx: Ctx, id: string, index: number, choice: number) {
  return db.transaction(async (tx) => {
    const [g] = await tx.select().from(s.gameSessions).where(and(eq(s.gameSessions.id, id), eq(s.gameSessions.schoolId, ctx.school.id))).for("update");
    if (!g) throw new UserError("Game not found.");
    const me = (await tx.select().from(s.gamePlayers).where(and(eq(s.gamePlayers.sessionId, g.id), eq(s.gamePlayers.userId, ctx.user.id))))[0];
    if (!me) throw new Forbidden("Join the game with its code first.");
    const q = g.questions[index];
    const already = !!(await tx.select({ i: s.gameAnswers.index }).from(s.gameAnswers).where(and(eq(s.gameAnswers.playerId, me.id), eq(s.gameAnswers.index, index))))[0];
    const ms = g.questionAt ? Date.now() - g.questionAt.getTime() : 0;
    const refusal = answerRefusal({ mode: g.mode, status: g.status, index, current: g.current, total: g.questions.length, choice, options: q?.options.length ?? 0, already, ms, seconds: g.seconds });
    if (refusal) throw new UserError(refusal);
    const correct = choice === q.answer;
    const pts = g.mode === "live" ? points(correct, ms, g.seconds) : correct ? 100 : 0;
    await tx.insert(s.gameAnswers).values({ sessionId: g.id, playerId: me.id, index, choice, correct, ms: Math.max(0, ms), points: pts });
    const [p] = await tx.update(s.gamePlayers).set({ score: sql`${s.gamePlayers.score} + ${pts}` }).where(eq(s.gamePlayers.id, me.id)).returning();
    let practice = 0;
    if (g.mode === "practice") {
      practice = await recordPractice(tx, { schoolId: ctx.school.id, userId: ctx.user.id, questionId: q.bankItemId, correct });
      // Practice moves on by itself; the answer to this question is shown straight away.
      const last = index + 1 >= g.questions.length;
      await tx.update(s.gameSessions).set(last ? { status: "finished", finishedAt: new Date() } : { current: index + 1, questionAt: new Date() }).where(eq(s.gameSessions.id, g.id));
    }
    return { correct, answer: g.mode === "practice" ? q.answer : null, points: pts, score: p.score, practicePoints: g.mode === "practice" ? practice : null, finished: g.mode === "practice" && index + 1 >= g.questions.length };
  });
}

/** Games this person hosted or played, newest first. */
export async function myGames(ctx: Ctx, limit = 30) {
  const played = db.select({ id: s.gamePlayers.sessionId }).from(s.gamePlayers).where(eq(s.gamePlayers.userId, ctx.user.id));
  const rows = await db.select().from(s.gameSessions)
    .where(and(eq(s.gameSessions.schoolId, ctx.school.id), or(and(eq(s.gameSessions.hostId, ctx.user.id), eq(s.gameSessions.mode, "live")), inArray(s.gameSessions.id, played))))
    .orderBy(desc(s.gameSessions.createdAt)).limit(limit);
  const scores = rows.length ? await db.select().from(s.gamePlayers).where(and(inArray(s.gamePlayers.sessionId, rows.map((r) => r.id)), eq(s.gamePlayers.userId, ctx.user.id))) : [];
  const counts = rows.length ? await db.select({ id: s.gamePlayers.sessionId, n: sql<number>`count(*)::int` }).from(s.gamePlayers).where(inArray(s.gamePlayers.sessionId, rows.map((r) => r.id))).groupBy(s.gamePlayers.sessionId) : [];
  return rows.map((g: Session) => ({
    id: g.id, title: g.title, mode: g.mode, status: g.status, hosting: g.hostId === ctx.user.id && g.mode === "live", code: g.hostId === ctx.user.id ? g.code : null,
    questions: g.questions.length, players: counts.find((c) => c.id === g.id)?.n ?? 0, myScore: scores.find((x) => x.sessionId === g.id)?.score ?? null, createdAt: g.createdAt,
  }));
}

/** Subjects a student can practise, with their questions: those with at least three playable ones for their class level. */
export async function practiceQuestions(ctx: Ctx) {
  const en = await myEnrolment(ctx);
  if (!en) return [];
  const levelId = await levelOf(en.streamId);
  const rows = await db.select({ id: s.questionBankItems.id, subjectId: s.questionBankItems.subjectId, kind: s.questionBankItems.kind, prompt: s.questionBankItems.prompt, options: s.questionBankItems.options, answer: s.questionBankItems.answer, name: s.subjects.name })
    .from(s.questionBankItems).innerJoin(s.subjects, eq(s.subjects.id, s.questionBankItems.subjectId))
    .where(and(eq(s.questionBankItems.schoolId, ctx.school.id), eq(s.questionBankItems.kind, "mcq"), levelId ? or(eq(s.questionBankItems.levelId, levelId), isNull(s.questionBankItems.levelId)) : isNull(s.questionBankItems.levelId)));
  const by = new Map<string, { id: string; name: string; questions: string[] }>();
  for (const r of playable(rows)) { const x = by.get(r.subjectId) ?? { id: r.subjectId, name: r.name, questions: [] }; x.questions.push(r.id); by.set(r.subjectId, x); }
  return [...by.values()].filter((x) => x.questions.length >= GAME_MIN_QUESTIONS).sort((a, b) => a.name.localeCompare(b.name));
}
export const practiceSubjects = async (ctx: Ctx) => (await practiceQuestions(ctx)).map((x) => ({ id: x.id, name: x.name, n: x.questions.length }));

/** "class|subject" choices for hosting: each class and subject taught, then each subject for any class. */
export async function hostChoices(ctx: Ctx) {
  const { pairs, subjectName } = await teachOptions(ctx);
  const subjects = [...new Set(pairs.map((p) => p.subjectId))];
  return [...pairs.map((p) => ({ value: p.value, label: p.label })), ...subjects.map((id) => ({ value: `|${id}`, label: `Any class · ${subjectName(id)}` }))];
}
