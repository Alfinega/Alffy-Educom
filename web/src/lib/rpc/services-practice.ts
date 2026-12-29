import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { PracticeService } from "@educom/brain/api";
import { callOf, invalid, uuid } from "./auth";
import { board, challengeView, classPractice, createChallenge, listChallenges, myProgress, setBoard, setChallengeLive, submitAnswer } from "../practice";
import { DIFFICULTIES, LANGUAGES, MAX_CODE, isProgram, type Case } from "../practice-rules";

/* Coding practice over the API (C-EDU-112). The same rules as the screens: lib/practice.ts. */

const opt = <T,>(v: T | null | undefined) => (v == null ? undefined : v);
const one = (v: string | undefined, allowed: readonly string[], name: string) => { if (v && !allowed.includes(v)) throw invalid(`${name} must be one of: ${allowed.join(", ")}.`); return v || undefined; };
const parse = (v: string, name: string) => { try { return JSON.parse(v) as unknown; } catch { throw invalid(`${name} must be JSON.`); } };
type Item = Awaited<ReturnType<typeof listChallenges>>[number];
const itemOut = (c: Item) => ({ key: c.key, title: c.title, language: c.language, difficulty: c.difficulty, points: c.points, own: c.own, live: c.live, solved: c.solved, myTries: c.tries, triedBy: c.triedBy, solvedBy: c.solvedBy });

export function practiceRoutes(r: ConnectRouter) {
  r.service(PracticeService, {
    async listPracticeChallenges(req, hc) {
      const language = one(req.language, LANGUAGES, "language"), difficulty = one(req.difficulty, DIFFICULTIES, "difficulty");
      return { challenges: (await listChallenges(callOf(hc).ctx)).filter((c) => (!language || c.language === language) && (!difficulty || c.difficulty === difficulty)).map(itemOut) };
    },
    async getPracticeChallenge(req, hc) {
      const { ctx } = callOf(hc);
      const c = await challengeView(ctx, req.key), row = (await listChallenges(ctx)).find((x) => x.key === c.key);
      const program = isProgram(c);
      return {
        challenge: row && itemOut(row), prompt: c.prompt, functionName: c.functionName, starterCode: c.starterCode, explanation: opt(c.explanation), lastCode: opt(c.lastCode),
        checks: c.cases.map((x) => ({ input: program ? String(x.args[0]) : JSON.stringify(x.args), expected: x.hidden ? undefined : program ? String(x.expected) : JSON.stringify(x.expected), hidden: x.hidden })),
      };
    },
    async submitPracticeAnswer(req, hc) {
      const { ctx } = callOf(hc);
      if (req.code.length > MAX_CODE) throw invalid("code must be under 20,000 characters.");
      const program = isProgram(await challengeView(ctx, req.key));
      const v = await submitAnswer(ctx, req.key, { code: req.code, outputs: req.outputs.map((o) => (o.error ? { error: o.error } : { value: o.value === undefined ? undefined : program ? o.value : parse(o.value, "value") })) });
      return { correct: v.correct, passed: v.cases.map((c) => c.passed), points: v.points, alreadySolved: v.already, explanation: opt(v.explanation) };
    },
    async getPracticeProgress(_req, hc) {
      const p = await myProgress(callOf(hc).ctx);
      return { points: p.points, solved: p.solved, total: p.total, streakDays: p.streak.now, bestStreakDays: p.streak.best, months: p.months };
    },
    async getPracticeBoard(req, hc) {
      const b = await board(callOf(hc).ctx, (one(req.scope, ["class", "school"], "scope") ?? "school") as "class", (one(req.period, ["month", "all"], "period") ?? "month") as "month");
      return { shownToStudents: b.on, rows: b.rows, me: opt(b.me), players: b.players };
    },
    async getClassPractice(req, hc) {
      const v = await classPractice(callOf(hc).ctx, uuid(req.classId, "class_id", true)!);
      return { classId: v.id, className: v.className, students: v.rows.map((x) => ({ ...x, lastAt: x.lastAt ? timestampFromDate(x.lastAt) : undefined })) };
    },
    async createPracticeChallenge(req, hc) {
      const { ctx } = callOf(hc);
      const functionName = req.functionName?.trim() ?? "", program = isProgram({ language: req.language, functionName });
      const cases: Case[] = req.checks.map((c) => {
        if (c.expected === undefined) throw invalid("Every check needs its expected answer.");
        const args = program ? [c.input] : parse(c.input || "[]", "input");
        if (!Array.isArray(args)) throw invalid("input must be a JSON list of the function's inputs.");
        return { args, expected: program ? c.expected : parse(c.expected, "expected"), ...(c.hidden && { hidden: true }) };
      });
      return { key: await createChallenge(ctx, { title: req.title, language: req.language, difficulty: req.difficulty, prompt: req.prompt, functionName, starterCode: req.starterCode ?? "", explanation: req.explanation ?? "", cases }) };
    },
    async setPracticeChallengeLive(req, hc) { await setChallengeLive(callOf(hc).ctx, req.key, req.live); return {}; },
    async setPracticeBoard(req, hc) { await setBoard(callOf(hc).ctx, req.shownToStudents); return {}; },
  });
}
