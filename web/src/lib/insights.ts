import "server-only";
import { and, avg, count, eq, gte, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { canEnterGrades, gradableScope } from "./scope";
import { activeYear, currentTerm, roster, termsOf } from "./queries";
import { gradingFor } from "./grade-scales";
import { change, pct, predictNext, riskOf, type Prediction, type Risk } from "./predict-rules";

/* Predicted scores and teacher insights (C-EDU-069). Predictions use published totals only; a teacher's own view of
   the current term also counts marks they have entered but not yet published, and says so. */

const NONE = "00000000-0000-0000-0000-000000000000";

export type PredictionRow = { studentId: string; name: string; subjectId: string; subject: string; history: { termId: string; total: number }[]; prediction: Prediction; risk: Risk };

/** Predictions for the learners of a class this year, for one subject or every subject the person may see there. */
export async function classPredictions(ctx: Ctx, streamId: string, subjectId?: string): Promise<PredictionRow[]> {
  const year = await activeYear(ctx.school.id);
  if (!year) return [];
  const learners = await roster(streamId, year.id);
  if (!learners.length) return [];
  const order = new Map((await termsOf(ctx.school.id)).reverse().map((t, i) => [t.id, i]));
  const rows = await db.select({ a: s.assessments, subject: s.subjects.name }).from(s.assessments).innerJoin(s.subjects, eq(s.subjects.id, s.assessments.subjectId))
    .where(and(eq(s.assessments.schoolId, ctx.school.id), inArray(s.assessments.studentId, learners.map((l) => l.id)), eq(s.assessments.status, "published"), isNotNull(s.assessments.total),
      subjectId ? eq(s.assessments.subjectId, subjectId) : undefined));
  const allowed = new Map<string, boolean>();
  for (const id of new Set(rows.map((r) => r.a.subjectId))) allowed.set(id, await canEnterGrades(ctx, streamId, id));
  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    if (!allowed.get(r.a.subjectId)) continue;
    const k = `${r.a.studentId}|${r.a.subjectId}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const [cls] = await db.select({ levelId: s.streams.levelId }).from(s.streams).where(eq(s.streams.id, streamId));
  const { passMark } = gradingFor(ctx.school.settings.grading, cls?.levelId);
  const out: PredictionRow[] = [];
  for (const [k, g] of groups) {
    const [studentId] = k.split("|");
    const history = g.filter((r) => order.has(r.a.termId)).sort((x, y) => order.get(x.a.termId)! - order.get(y.a.termId)!).map((r) => ({ termId: r.a.termId, total: Number(r.a.total) }));
    const prediction = predictNext(history.map((h) => h.total));
    if (!prediction) continue;
    const l = learners.find((x) => x.id === studentId)!;
    out.push({ studentId, name: `${l.firstName} ${l.lastName}`, subjectId: g[0].a.subjectId, subject: g[0].subject, history, prediction, risk: riskOf(prediction.predicted, passMark) });
  }
  return out.sort((a, b) => a.prediction.predicted - b.prediction.predicted);
}

export type PairInsight = {
  streamId: string; subjectId: string; learners: number;
  average: number | null; previousAverage: number | null; change: number | null; marksEntered: number; marksPublished: number;
  atRisk: number; borderline: number; handInRate: number | null; toMark: number; examAnswersToMark: number;
};

/** One line per class and subject the person teaches (or the pairs asked for, for an admin). */
export async function teacherInsights(ctx: Ctx, only?: { streamId: string; subjectId: string }[]): Promise<PairInsight[]> {
  const year = await activeYear(ctx.school.id);
  const term = await currentTerm(ctx.school.id);
  if (!year || !term) return [];
  const scope = await gradableScope(ctx);
  let pairs = only ?? (scope ? scope.pairs : []);
  if (scope && only) pairs = (await Promise.all(only.map(async (p) => ((await canEnterGrades(ctx, p.streamId, p.subjectId)) ? p : null)))).filter((p): p is NonNullable<typeof p> => !!p);
  pairs = [...new Map(pairs.map((p) => [`${p.streamId}|${p.subjectId}`, p])).values()].slice(0, 40);
  const terms = await termsOf(ctx.school.id);
  const prev = terms[terms.findIndex((t) => t.id === term.id) + 1];
  const since = new Date(Date.now() - 30 * 86400_000);
  const out: PairInsight[] = [];
  for (const p of pairs) {
    const learners = await roster(p.streamId, year.id);
    const ids = learners.map((l) => l.id).concat(NONE);
    const base = and(eq(s.assessments.schoolId, ctx.school.id), eq(s.assessments.subjectId, p.subjectId), inArray(s.assessments.studentId, ids), isNotNull(s.assessments.total));
    const [[now], [before], asg, [ungraded], [exam]] = await Promise.all([
      db.select({ avg: avg(s.assessments.total), n: count(), pub: sql<number>`count(*) filter (where ${s.assessments.status} = 'published')::int` }).from(s.assessments).where(and(base, eq(s.assessments.termId, term.id))),
      prev ? db.select({ avg: avg(s.assessments.total) }).from(s.assessments).where(and(base, eq(s.assessments.termId, prev.id), eq(s.assessments.status, "published"))) : Promise.resolve([{ avg: null }]),
      db.select({ id: s.assignments.id, subs: sql<number>`(select count(*)::int from submissions x where x.assignment_id = ${s.assignments.id})` }).from(s.assignments)
        .where(and(eq(s.assignments.streamId, p.streamId), eq(s.assignments.subjectId, p.subjectId), gte(s.assignments.dueAt, since))),
      db.select({ n: count() }).from(s.submissions).innerJoin(s.assignments, eq(s.assignments.id, s.submissions.assignmentId))
        .where(and(eq(s.assignments.streamId, p.streamId), eq(s.assignments.subjectId, p.subjectId), isNull(s.submissions.score))),
      db.select({ n: count() }).from(s.examAttempts).innerJoin(s.exams, eq(s.exams.id, s.examAttempts.examId))
        .where(and(eq(s.exams.streamId, p.streamId), eq(s.exams.subjectId, p.subjectId), isNotNull(s.examAttempts.submittedAt), isNull(s.examAttempts.score))),
    ]);
    const preds = await classPredictions(ctx, p.streamId, p.subjectId);
    const average = now.avg == null ? null : Math.round(Number(now.avg) * 10) / 10;
    const previousAverage = before.avg == null ? null : Math.round(Number(before.avg) * 10) / 10;
    const handed = asg.reduce((a, x) => a + x.subs, 0);
    out.push({
      streamId: p.streamId, subjectId: p.subjectId, learners: learners.length, average, previousAverage, change: change(average, previousAverage),
      marksEntered: now.n, marksPublished: now.pub, atRisk: preds.filter((x) => x.risk === "at_risk").length, borderline: preds.filter((x) => x.risk === "borderline").length,
      handInRate: pct(handed, asg.length * learners.length), toMark: ungraded.n, examAnswersToMark: exam.n,
    });
  }
  return out;
}
