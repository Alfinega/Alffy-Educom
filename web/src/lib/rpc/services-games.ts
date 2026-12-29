import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { GameService } from "@educom/brain/api";
import { callOf, invalid, uuid } from "./auth";
import { answerGame, createGame, gameView, joinGame, myGames, startPractice, stepGame } from "../games";
import { GAME_MAX_QUESTIONS, GAME_MAX_SECONDS, GAME_MIN_QUESTIONS, GAME_MIN_SECONDS } from "../game-rules";

/* Learning lab games over the API (C-EDU-081). The same rules as the screens: lib/games.ts. */

type HC = Parameters<typeof callOf>[0];
function lab(hc: HC) {
  const { ctx } = callOf(hc);
  if (!ctx.perms.has("learning.teach") && !ctx.perms.has("learning.study")) throw invalid("Games are for teachers and students.");
  return ctx;
}
const opt = <T,>(v: T | null | undefined) => (v == null ? undefined : v);
type View = Awaited<ReturnType<typeof gameView>>;
const gameOut = (g: View) => ({
  id: g.id, title: g.title, mode: g.mode, status: g.status, host: g.host, code: opt(g.code), index: g.index, total: g.total, seconds: g.seconds,
  timeLeftMs: opt(g.timeLeftMs == null ? null : Math.round(g.timeLeftMs)),
  question: g.question ? { prompt: g.question.prompt, options: g.question.options, answer: opt(g.question.answer) } : undefined,
  answered: g.answered, players: g.players, counts: g.counts ?? [],
  me: g.me ? { score: g.me.score, rank: opt(g.me.rank), choice: opt(g.me.choice), correct: opt(g.me.correct), points: opt(g.me.points) } : undefined,
  leaderboard: g.leaderboard, subjectId: g.subjectId, classId: opt(g.streamId),
});

export function gameRoutes(r: ConnectRouter) {
  r.service(GameService, {
    async listGames(_req, hc) {
      const games = await myGames(lab(hc));
      return { games: games.map((g) => ({ ...g, code: opt(g.code), myScore: opt(g.myScore), createdAt: timestampFromDate(g.createdAt) })) };
    },
    async getGame(req, hc) {
      const ctx = lab(hc);
      return { game: gameOut(await gameView(ctx, uuid(req.id, "id", true)!)) };
    },
    async createGame(req, hc) {
      const ctx = lab(hc);
      if (req.count < GAME_MIN_QUESTIONS || req.count > GAME_MAX_QUESTIONS) throw invalid(`count must be ${GAME_MIN_QUESTIONS} to ${GAME_MAX_QUESTIONS}`);
      if (req.seconds < GAME_MIN_SECONDS || req.seconds > GAME_MAX_SECONDS) throw invalid(`seconds must be ${GAME_MIN_SECONDS} to ${GAME_MAX_SECONDS}`);
      const g = await createGame(ctx, { subjectId: uuid(req.subjectId, "subject_id", true)!, streamId: uuid(req.classId, "class_id") ?? null, topic: req.topic?.slice(0, 80) || null, count: req.count, seconds: req.seconds, title: req.title?.slice(0, 80) || null });
      return { game: gameOut(await gameView(ctx, g.id)) };
    },
    async startPractice(req, hc) {
      const ctx = lab(hc);
      const g = await startPractice(ctx, uuid(req.subjectId, "subject_id", true)!);
      return { game: gameOut(await gameView(ctx, g.id)) };
    },
    async joinGame(req, hc) {
      const ctx = lab(hc);
      if (!/^\d{6}$/.test(req.code.trim())) throw invalid("code must be six digits");
      const g = await joinGame(ctx, req.code);
      return { game: gameOut(await gameView(ctx, g.id)) };
    },
    async stepGame(req, hc) {
      const ctx = lab(hc);
      if (!["start", "reveal", "next", "end"].includes(req.step)) throw invalid("step must be start, reveal, next or end");
      const id = uuid(req.id, "id", true)!;
      await stepGame(ctx, id, req.step as "start" | "reveal" | "next" | "end");
      return { game: gameOut(await gameView(ctx, id)) };
    },
    async answerGame(req, hc) {
      const ctx = lab(hc);
      const r = await answerGame(ctx, uuid(req.id, "id", true)!, req.index, req.choice);
      return { correct: r.correct, points: r.points, score: r.score, answer: opt(r.answer), finished: r.finished, practicePoints: opt(r.practicePoints) };
    },
  });
}
