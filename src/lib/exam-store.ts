import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { autoScore, overdue } from "./exams";

type Attempt = typeof s.examAttempts.$inferSelect;

/** Submit an attempt once. Short answers leave the score empty until the teacher marks them. */
export async function finalizeAttempt(a: Attempt, auto: boolean, answers = a.answers) {
  const qs = await db.select().from(s.examQuestions).where(eq(s.examQuestions.examId, a.examId));
  const auto_ = autoScore(qs, answers);
  await db.update(s.examAttempts).set({
    answers, submittedAt: new Date(), autoSubmitted: auto, autoScore: auto_, score: qs.some((q) => q.kind === "short") ? null : auto_,
  }).where(and(eq(s.examAttempts.id, a.id), isNull(s.examAttempts.submittedAt)));
}

/** Submit every attempt past its deadline and grace period, with what was last saved. */
export async function finalizeOverdue(examId: string) {
  const e = await db.query.exams.findFirst({ where: eq(s.exams.id, examId) });
  if (!e) return;
  const open = await db.select().from(s.examAttempts).where(and(eq(s.examAttempts.examId, examId), isNull(s.examAttempts.submittedAt)));
  for (const a of open) if (overdue(e, a)) await finalizeAttempt(a, true);
}
