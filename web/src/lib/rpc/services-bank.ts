import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { QuestionBankService } from "@educom/brain/api";
import { schema as s } from "@/db";
import { callOf, invalid, uuid } from "./auth";
import { addToBank, listBank, removeFromBank, saveExamQuestionToBank, useInExam } from "../question-bank";

const opt = <T>(v: T | null | undefined) => v ?? undefined;
type HC = Parameters<typeof callOf>[0];
const teacher = (hc: HC) => {
  const { ctx } = callOf(hc);
  if (!ctx.perms.has("learning.teach")) throw invalid("The question bank isn't open to this key's owner.");
  return ctx;
};
const out = (q: typeof s.questionBankItems.$inferSelect) => ({
  id: q.id, subjectId: q.subjectId, levelId: opt(q.levelId), topic: opt(q.topic), kind: q.kind, prompt: q.prompt, options: q.options,
  answer: q.kind === "mcq" && q.answer != null ? String.fromCharCode(65 + Number(q.answer)) : opt(q.answer), marks: q.marks, timesUsed: q.timesUsed, createdBy: opt(q.createdBy),
});
/* The library throws UserError and Forbidden; the API's interceptor turns them into rejected and forbidden answers. */
const run = <T>(fn: () => Promise<T>) => fn();

/** The question bank on the developer API (C-EDU-068, D-EDU-104). */
export function bankRoutes(r: ConnectRouter) {
  r.service(QuestionBankService, {
    async listBankQuestions(req, hc) {
      const ctx = teacher(hc);
      if (req.kind && !["mcq", "short"].includes(req.kind)) throw invalid("kind must be mcq or short.");
      const rows = await listBank(ctx, { subjectId: uuid(req.subjectId, "subject_id"), levelId: uuid(req.levelId, "level_id"), kind: req.kind, search: req.search?.slice(0, 100) });
      return { questions: rows.map(out) };
    },
    async addBankQuestion(req, hc) {
      const ctx = teacher(hc);
      if (req.options.some((o) => o.includes("\n"))) throw invalid("An option can't contain a line break.");
      return { question: out(await run(() => addToBank(ctx, { subjectId: uuid(req.subjectId, "subject_id", true)!, levelId: uuid(req.levelId, "level_id") ?? null, topic: req.topic ?? null, kind: req.kind, prompt: req.prompt, options: req.options, answer: req.answer ?? null, marks: req.marks }))) };
    },
    async removeBankQuestion(req, hc) {
      const ctx = teacher(hc);
      await run(() => removeFromBank(ctx, uuid(req.questionId, "question_id", true)!));
      return { note: "Removed from the bank." };
    },
    async saveExamQuestionToBank(req, hc) {
      const ctx = teacher(hc);
      return { question: out(await run(() => saveExamQuestionToBank(ctx, uuid(req.examQuestionId, "exam_question_id", true)!, req.topic ?? null))) };
    },
    async addBankQuestionsToExam(req, hc) {
      const ctx = teacher(hc);
      const ids = req.questionIds.map((x, i) => uuid(x, `question_ids[${i}]`, true)!);
      const r = await run(() => useInExam(ctx, uuid(req.examId, "exam_id", true)!, ids));
      return { added: r.added, skipped: r.skipped };
    },
  });
}
