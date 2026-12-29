import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { and, eq } from "drizzle-orm";
import { InsightsService } from "@educom/brain/api";
import { db, schema as s } from "@/db";
import { callOf, invalid, notFound, uuid } from "./auth";
import { classPredictions, teacherInsights } from "../insights";
import { gradingFor } from "../grade-scales";
import { resultsCube } from "../chart3d";

type HC = Parameters<typeof callOf>[0];
const teacher = (hc: HC) => {
  const { ctx } = callOf(hc);
  if (!ctx.perms.has("grades.enter")) throw invalid("Teaching insights aren't open to this key's owner.");
  return ctx;
};
async function myClass(schoolId: string, id: string) {
  if (!(await db.query.streams.findFirst({ where: and(eq(s.streams.id, id), eq(s.streams.schoolId, schoolId)) }))) throw notFound("No class with that id.");
}

/** Predicted scores and teaching insights on the developer API (C-EDU-069, D-EDU-104). */
export function insightsRoutes(r: ConnectRouter) {
  r.service(InsightsService, {
    async getResultsCube(req, hc) {
      const ctx = teacher(hc);
      return resultsCube(ctx, uuid(req.termId, "term_id") ?? null);
    },
    async getPredictions(req, hc) {
      const ctx = teacher(hc);
      const classId = uuid(req.classId, "class_id", true)!;
      await myClass(ctx.school.id, classId);
      const [cls] = await db.select({ levelId: s.streams.levelId }).from(s.streams).where(eq(s.streams.id, classId));
      const rows = await classPredictions(ctx, classId, uuid(req.subjectId, "subject_id"));
      return {
        passMark: gradingFor(ctx.school.settings.grading, cls?.levelId).passMark,
        predictions: rows.map((x) => ({ studentId: x.studentId, name: x.name, subjectId: x.subjectId, subject: x.subject, history: x.history.map((h) => h.total), predicted: x.prediction.predicted, trend: x.prediction.trend, confidence: x.prediction.confidence, risk: x.risk })),
      };
    },
    async getTeachingInsights(req, hc) {
      const ctx = teacher(hc);
      const classId = uuid(req.classId, "class_id");
      let pairs: { streamId: string; subjectId: string }[] | undefined;
      if (classId) {
        await myClass(ctx.school.id, classId);
        pairs = (await db.selectDistinct({ subjectId: s.teachingAssignments.subjectId }).from(s.teachingAssignments).where(eq(s.teachingAssignments.streamId, classId))).map((t) => ({ streamId: classId, subjectId: t.subjectId }));
      }
      const lines = await teacherInsights(ctx, pairs);
      return {
        insights: lines.map((l) => ({
          classId: l.streamId, subjectId: l.subjectId, learners: l.learners, average: l.average ?? undefined, previousAverage: l.previousAverage ?? undefined, change: l.change ?? undefined,
          marksEntered: l.marksEntered, marksPublished: l.marksPublished, atRisk: l.atRisk, borderline: l.borderline, handInRate: l.handInRate ?? undefined, assignmentsToMark: l.toMark, examAnswersToMark: l.examAnswersToMark,
        })),
      };
    },
  });
}
