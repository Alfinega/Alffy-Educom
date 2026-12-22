import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { and, eq, inArray, type SQL } from "drizzle-orm";
import { CompetencyService } from "@educom/brain/api";
import { db, schema as s } from "@/db";
import { callOf, invalid, notFound, uuid } from "./auth";
import { runAction } from "./bridge";
import { canEnterGrades, gradableScope } from "../scope";
import { learnersTaking, loadSheet } from "../gradebook";
import { removeProject, saveLscSheet, publishLscSheet, reopenLscSheet, saveProject } from "@/app/(app)/gradebook/actions";

const opt = <T>(v: T | null | undefined) => v ?? undefined;
const num = (v: string | null | undefined) => (v == null ? undefined : Number(v));
const NONE = "00000000-0000-0000-0000-000000000000";
type HC = Parameters<typeof callOf>[0];
type Perm = Parameters<ReturnType<typeof callOf>["ctx"]["perms"]["has"]>[0];
const need = (hc: HC, perm: Perm, what: string) => {
  const { ctx } = callOf(hc);
  if (!ctx.perms.has(perm)) throw invalid(`${what} isn't open to this key's owner.`);
  return ctx;
};
const part = (v: number | undefined, what: string) => {
  if (v == null) return "";
  if (!Number.isFinite(v) || v < 0 || v > 3) throw invalid(`${what} must be 0 to 3.`);
  return v;
};

/** The class, subject and term of a competency sheet, if the key's owner may enter scores there. */
async function sheetCtx(hc: HC, termId: string | undefined, classId: string | undefined, subjectId: string | undefined) {
  const ctx = need(hc, "grades.enter", "Competency scores");
  const t = uuid(termId, "term_id", true)!, c = uuid(classId, "class_id", true)!, sub = uuid(subjectId, "subject_id", true)!;
  const term = await db.query.terms.findFirst({ where: and(eq(s.terms.id, t), eq(s.terms.schoolId, ctx.school.id)) });
  const subject = await db.query.subjects.findFirst({ where: and(eq(s.subjects.id, sub), eq(s.subjects.schoolId, ctx.school.id)) });
  const [stream] = await db.select({ id: s.streams.id, levelId: s.streams.levelId, curriculum: s.levels.curriculum }).from(s.streams).innerJoin(s.levels, eq(s.levels.id, s.streams.levelId))
    .where(and(eq(s.streams.id, c), eq(s.streams.schoolId, ctx.school.id)));
  if (!term || !subject || !stream) throw notFound("No term, class or subject with that id.");
  if (stream.curriculum !== "lsc") throw invalid("This class is marks-based: use the mark sheet methods.");
  if (!(await canEnterGrades(ctx, c, sub))) throw notFound("This key's owner doesn't teach that class and subject.");
  return { ctx, term, subject, stream };
}
async function sheetOut(schoolId: string, term: typeof s.terms.$inferSelect, stream: { id: string; levelId: string }, subject: typeof s.subjects.$inferSelect) {
  const [topics, learners, sheet] = await Promise.all([
    db.select().from(s.curriculumTopics).where(and(eq(s.curriculumTopics.subjectId, subject.id), eq(s.curriculumTopics.levelId, stream.levelId), eq(s.curriculumTopics.term, term.number))).orderBy(s.curriculumTopics.sortOrder, s.curriculumTopics.title),
    learnersTaking(schoolId, stream.id, term.yearId, stream.levelId, subject),
    loadSheet(term.id, stream.id, subject.id),
  ]);
  return {
    sheetId: sheet.sheet?.id, status: sheet.sheet?.status ?? "none",
    topics: topics.map((t) => ({ id: t.id, title: t.title, competency: t.competency, theme: opt(t.theme) })),
    learners: learners.map((l) => {
      const n = sheet.notes.find((x) => x.studentId === l.id);
      return {
        studentId: l.id, name: `${l.first} ${l.last}`,
        scores: Object.fromEntries(sheet.scores.filter((x) => x.studentId === l.id).map((x) => [x.topicId, Number(x.score)])),
        genericSkills: opt(n?.genericSkills), remark: opt(n?.remark), endOfYear: num(n?.endOfYear),
      };
    }),
  };
}
async function projectsOut(where: SQL) {
  const rows = await db.select().from(s.learnerProjects).where(where).orderBy(s.learnerProjects.title);
  return rows.map((p) => ({
    id: p.id, studentId: p.studentId, termId: p.termId, subjectId: opt(p.subjectId), title: p.title,
    implementation: num(p.implementation), reporting: num(p.reporting), dissemination: num(p.dissemination), score: num(p.score), forUneb: p.forUneb,
  }));
}

/** Lower Secondary competency sheets and projects on the developer API (D-EDU-104). */
export function batch5Routes(r: ConnectRouter) {
  r.service(CompetencyService, {
    async getCompetencySheet(req, hc) {
      const { ctx, term, subject, stream } = await sheetCtx(hc, req.termId, req.classId, req.subjectId);
      return sheetOut(ctx.school.id, term, stream, subject);
    },
    async saveCompetencySheet(req, hc) {
      const { ctx, term, subject, stream } = await sheetCtx(hc, req.termId, req.classId, req.subjectId);
      if (!req.scores.length && !req.notes.length && !req.submit) throw invalid("Give at least one score or note.");
      if (req.scores.length > 5000 || req.notes.length > 300) throw invalid("Too many rows in one call.");
      const fields: Record<string, string> = { termId: term.id, streamId: stream.id, subjectId: subject.id, intent: req.submit ? "submit" : "save" };
      // The screen's form always sends every box, so a score it doesn't send is kept as it is: send what's already there.
      const current = await loadSheet(term.id, stream.id, subject.id);
      for (const x of current.scores) fields[`s:${x.studentId}:${x.topicId}`] = String(Number(x.score));
      for (const n of current.notes) {
        fields[`g:${n.studentId}`] = n.genericSkills ?? ""; fields[`r:${n.studentId}`] = n.remark ?? ""; fields[`e:${n.studentId}`] = n.endOfYear == null ? "" : String(Number(n.endOfYear));
      }
      req.scores.forEach((x, i) => { fields[`s:${uuid(x.studentId, `scores[${i}].student_id`, true)}:${uuid(x.topicId, `scores[${i}].topic_id`, true)}`] = x.score; });
      req.notes.forEach((n, i) => {
        const id = uuid(n.studentId, `notes[${i}].student_id`, true);
        if (n.genericSkills != null) fields[`g:${id}`] = n.genericSkills;
        if (n.remark != null) fields[`r:${id}`] = n.remark;
        if (n.endOfYear != null) fields[`e:${id}`] = n.endOfYear;
      });
      const note = await runAction(saveLscSheet, fields);
      return { note, sheet: await sheetOut(ctx.school.id, term, stream, subject) };
    },
    async publishCompetencySheet(req, hc) {
      need(hc, "grades.publish", "Publishing scores");
      return { note: await runAction(publishLscSheet, { id: uuid(req.sheetId, "sheet_id", true) }) };
    },
    async reopenCompetencySheet(req, hc) {
      need(hc, "grades.publish", "Reopening scores");
      return { note: await runAction(reopenLscSheet, { sheetId: uuid(req.sheetId, "sheet_id", true), reason: req.reason }) };
    },
    async listProjects(req, hc) {
      const ctx = need(hc, "grades.enter", "Projects");
      const where: SQL[] = [eq(s.learnerProjects.schoolId, ctx.school.id)];
      const studentId = uuid(req.studentId, "student_id"), classId = uuid(req.classId, "class_id"), termId = uuid(req.termId, "term_id");
      if (!studentId && !classId) throw invalid("Give a student_id or a class_id.");
      if (studentId) where.push(eq(s.learnerProjects.studentId, studentId));
      if (termId) where.push(eq(s.learnerProjects.termId, termId));
      if (classId) {
        const scope = await gradableScope(ctx);
        if (scope && !scope.departments.length && !scope.pairs.some((p) => p.streamId === classId)) throw notFound("This key's owner doesn't teach that class.");
        const ids = (await db.select({ id: s.enrolments.studentId }).from(s.enrolments).where(and(eq(s.enrolments.streamId, classId), eq(s.enrolments.schoolId, ctx.school.id)))).map((x) => x.id);
        where.push(inArray(s.learnerProjects.studentId, ids.length ? ids : [NONE]));
      }
      return { projects: await projectsOut(and(...where)!) };
    },
    async saveProject(req, hc) {
      const ctx = need(hc, "grades.enter", "Projects");
      const id = uuid(req.id, "id"), studentId = uuid(req.studentId, "student_id", true)!, termId = uuid(req.termId, "term_id", true)!;
      const before = new Set((await db.select({ id: s.learnerProjects.id }).from(s.learnerProjects).where(eq(s.learnerProjects.studentId, studentId))).map((x) => x.id));
      const note = await runAction(saveProject, {
        id: id ?? "", studentId, termId, subjectId: uuid(req.subjectId, "subject_id") ?? "", title: req.title,
        implementation: part(req.implementation, "implementation"), reporting: part(req.reporting, "reporting"), dissemination: part(req.dissemination, "dissemination"), forUneb: req.forUneb,
      });
      const pid = id ?? (await db.select({ id: s.learnerProjects.id }).from(s.learnerProjects).where(and(eq(s.learnerProjects.studentId, studentId), eq(s.learnerProjects.schoolId, ctx.school.id)))).find((x) => !before.has(x.id))?.id;
      if (!pid) throw notFound("The project was saved but couldn't be read back.");
      return { project: (await projectsOut(eq(s.learnerProjects.id, pid)))[0], note };
    },
    async removeProject(req, hc) {
      need(hc, "grades.enter", "Projects");
      return { note: await runAction(removeProject, { id: uuid(req.id, "id", true) }) };
    },
  });
}
