import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { PracticeService } from "@educom/brain/api";
import { callOf, invalid, uuid } from "./auth";
import { board, classPractice, myProgress, practiceList, setBoard } from "../practice";

/* Subject practice over the API (C-EDU-118). The same rules as the screens: lib/practice.ts. A round is played through GameService. */

const opt = <T,>(v: T | null | undefined) => (v == null ? undefined : v);
const one = (v: string | undefined, allowed: readonly string[], name: string) => { if (v && !allowed.includes(v)) throw invalid(`${name} must be one of: ${allowed.join(", ")}.`); return v || undefined; };

export function practiceRoutes(r: ConnectRouter) {
  r.service(PracticeService, {
    async listPracticeSubjects(_req, hc) { return { subjects: (await practiceList(callOf(hc).ctx)).map((x) => ({ subjectId: x.id, name: x.name, questions: x.questions, right: x.right })) }; },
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
    async setPracticeBoard(req, hc) { await setBoard(callOf(hc).ctx, req.shownToStudents); return {}; },
  });
}
