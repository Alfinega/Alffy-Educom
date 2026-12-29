import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { and, count, desc, eq, inArray, or, type SQL } from "drizzle-orm";
import { ExamService, GradingService, ReportCardService } from "@educom/brain/api";
import { db, schema as s } from "@/db";
import type { LevelScale } from "@/db/schema";
import { shares, type ClassTest } from "../class-tests";
import { copyTests, deleteTest, saveTest } from "../class-tests-admin";
import { testMarksOf, testsFor, testsOf } from "../class-tests-read";
import { marksContext, readMarksWorkbook } from "../marks-import";
import { ADMISSION, checkMarks, COURSEWORK, EXAM, NAME } from "../marks-sheet";
import { deleteScale, saveScale, scalesView } from "../grade-scales-admin";
import { callOf, invalid, notFound, page, pageInfo, uuid } from "./auth";
import { runAction } from "./bridge";
import { canEnterGrades } from "../scope";
import { gradableScope } from "../scope";
import { gradeFor } from "../grading";
import { gradingFor } from "../grade-scales";
import { usesMarks } from "../curriculum";
import { roster, streamLabel, streamsOf, termsOf, visibleStreamIds } from "../queries";
import { classResults } from "../results";
import { lscReportCard } from "../lsc-report-data";
import { addQuestion, createExam, grantExtraTime, markShort, removeQuestion, setExamStatus } from "@/app/(app)/exams/actions";
import { correctGrade, publishSheet, saveScores } from "@/app/(app)/grading/actions";
import { emailReportCards } from "@/app/(app)/reports/actions";

const ts = (d: Date | null | undefined) => (d ? timestampFromDate(d) : undefined);
const opt = <T>(v: T | null | undefined) => v ?? undefined;
const num = (v: string | null | undefined) => (v == null ? undefined : Number(v));
const NONE = "00000000-0000-0000-0000-000000000000";
const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
type HC = Parameters<typeof callOf>[0];
type Perm = Parameters<ReturnType<typeof callOf>["ctx"]["perms"]["has"]>[0];
const need = (hc: HC, perm: Perm, what: string) => {
  const { ctx } = callOf(hc);
  if (!ctx.perms.has(perm)) throw invalid(`${what} isn't open to this key's owner.`);
  return ctx;
};
const scaleOut = (x: LevelScale) => ({ id: x.id, name: x.name, passMark: x.passMark, bands: x.scale, levelIds: x.levelIds });
const letter = (i: number) => String.fromCharCode(65 + i);

/* ───────── Exams ───────── */

async function examsOut(rows: (typeof s.exams.$inferSelect)[]) {
  const ids = rows.map((e) => e.id).concat(NONE);
  const [qs, as] = await Promise.all([
    db.select({ e: s.examQuestions.examId, n: count() }).from(s.examQuestions).where(inArray(s.examQuestions.examId, ids)).groupBy(s.examQuestions.examId),
    db.select({ e: s.examAttempts.examId, n: count() }).from(s.examAttempts).where(inArray(s.examAttempts.examId, ids)).groupBy(s.examAttempts.examId),
  ]);
  return rows.map((e) => ({
    id: e.id, classId: e.streamId, subjectId: e.subjectId, title: e.title, instructions: opt(e.instructions), opensAt: ts(e.opensAt), closesAt: ts(e.closesAt),
    durationMin: e.durationMin, shuffle: e.shuffle, status: e.status, questionCount: qs.find((x) => x.e === e.id)?.n ?? 0, attemptCount: as.find((x) => x.e === e.id)?.n ?? 0,
  }));
}
const questionOut = (q: typeof s.examQuestions.$inferSelect) => ({
  id: q.id, position: q.position, kind: q.kind, prompt: q.prompt, options: q.options, marks: q.marks,
  answer: q.kind === "mcq" && q.answer != null ? letter(Number(q.answer)) : opt(q.answer),
});
async function attemptsOut(where: SQL) {
  const rows = await db.select({ a: s.examAttempts, f: s.students.firstName, l: s.students.lastName }).from(s.examAttempts).innerJoin(s.students, eq(s.students.id, s.examAttempts.studentId))
    .where(where).orderBy(s.students.lastName, s.students.firstName);
  return rows.map(({ a, f, l }) => ({
    id: a.id, studentId: a.studentId, studentName: `${f} ${l}`, startedAt: ts(a.startedAt), submittedAt: ts(a.submittedAt), autoSubmitted: a.autoSubmitted,
    extraMin: a.extraMin, focusLost: a.focusLost, autoScore: opt(a.autoScore), score: opt(a.score), answers: a.answers, manualScores: a.manualScores,
  }));
}
/** The exam, if the key's owner may manage it (the screens' rule: they teach that class and subject). */
async function myExam(hc: HC, id: string | undefined, field = "exam_id") {
  const ctx = need(hc, "learning.teach", "Exams");
  const e = await db.query.exams.findFirst({ where: and(eq(s.exams.id, uuid(id, field, true)!), eq(s.exams.schoolId, ctx.school.id)) });
  if (!e || !(await canEnterGrades(ctx, e.streamId, e.subjectId))) throw notFound("No exam with that id that this key's owner teaches.");
  return { ctx, e };
}
async function myAttempt(hc: HC, id: string | undefined) {
  const a = await db.query.examAttempts.findFirst({ where: eq(s.examAttempts.id, uuid(id, "attempt_id", true)!) });
  if (!a) throw notFound("No attempt with that id.");
  const { e } = await myExam(hc, a.examId);
  return { a, e };
}

/* ───────── Mark sheets ───────── */

async function sheetCtx(hc: HC, termId: string | undefined, classId: string | undefined, subjectId: string | undefined) {
  const ctx = need(hc, "grades.enter", "Mark sheets");
  const t = uuid(termId, "term_id", true)!, c = uuid(classId, "class_id", true)!, sub = uuid(subjectId, "subject_id", true)!;
  const term = (await termsOf(ctx.school.id)).find((x) => x.id === t);
  if (!term) throw notFound("No term with that id.");
  const stream = await db.query.streams.findFirst({ where: and(eq(s.streams.id, c), eq(s.streams.schoolId, ctx.school.id)) });
  const subject = await db.query.subjects.findFirst({ where: and(eq(s.subjects.id, sub), eq(s.subjects.schoolId, ctx.school.id)) });
  if (!stream || !subject) throw notFound("No class or subject with that id.");
  if (!(await canEnterGrades(ctx, c, sub))) throw notFound("This key's owner doesn't teach that class and subject.");
  return { ctx, term, streamId: c, subjectId: sub };
}
async function sheetRows(schoolId: string, termId: string, yearId: string, streamId: string, subjectId: string) {
  const learners = await roster(streamId, yearId);
  const marks = learners.length ? await db.select().from(s.assessments).where(and(eq(s.assessments.schoolId, schoolId), eq(s.assessments.termId, termId), eq(s.assessments.subjectId, subjectId), inArray(s.assessments.studentId, learners.map((l) => l.id)))) : [];
  const no = new Map((learners.length ? await db.select({ id: s.students.id, no: s.students.admissionNo }).from(s.students).where(inArray(s.students.id, learners.map((l) => l.id))) : []).map((x) => [x.id, x.no]));
  const tm = await testMarksOf(db, (await testsOf(db, schoolId, { termId, streamId, subjectId })).map((x) => x.id));
  return learners.map((l) => {
    const a = marks.find((m) => m.studentId === l.id);
    return { studentId: l.id, studentName: `${l.firstName} ${l.lastName}`, assessmentId: a?.id, coursework: num(a?.coursework), exam: num(a?.exam), total: num(a?.total), grade: opt(a?.grade), status: a?.status ?? "none", admissionNo: opt(no.get(l.id)), tests: Object.entries(tm.get(l.id) ?? {}).map(([testId, mark]) => ({ testId, mark })) };
  });
}
const testsOut = (tests: ClassTest[]) => { const share = shares(tests); return tests.map((x) => ({ ...x, takenOn: opt(x.takenOn), share: share.get(x.id) ?? 0 })); };
/** Test marks from a request as form fields. An id that isn't on the sheet is refused by name of the field. */
function testFields(given: { testId: string; mark?: number }[], tests: ClassTest[], at: string, prefix: string): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  given.forEach((g, i) => {
    const t = tests.find((x) => x.id === g.testId.toLowerCase());
    if (!t) throw invalid(`${at}tests[${i}].test_id isn't a test on this mark sheet.`);
    if (`${prefix}tests.${t.id}` in out) throw invalid(`${at}tests[${i}] gives ${t.name} twice.`);
    if (g.mark != null && (!Number.isFinite(g.mark) || g.mark < 0 || g.mark > t.maxMark)) throw invalid(`${at}tests[${i}].mark must be 0 to ${t.maxMark}.`);
    out[`${prefix}tests.${t.id}`] = g.mark ?? "";
  });
  return out;
}
/** On a sheet with tests, coursework is worked out. The same figure sent back is fine; another one is refused, not ignored. */
function noTypedCoursework(v: number | undefined, now: number | null | undefined, what: string) {
  if (v != null && v !== (now ?? null)) throw invalid(`${what}: this mark sheet has tests, so its coursework is worked out from them. Give tests instead.`);
}
const score = (v: number | undefined, what: string) => {
  if (v == null) return "";
  if (!Number.isFinite(v) || v < 0 || v > 100) throw invalid(`${what} must be 0 to 100.`);
  return v;
};

/** Online exams, mark sheets and report cards on the developer API (D-EDU-104). */
export function batch3Routes(r: ConnectRouter) {
  r.service(ExamService, {
    async listExams(req, hc) {
      const ctx = need(hc, "learning.teach", "Exams"), p = page(req.page);
      const where: SQL[] = [eq(s.exams.schoolId, ctx.school.id)];
      const classId = uuid(req.classId, "class_id");
      if (classId) where.push(eq(s.exams.streamId, classId));
      if (req.status) {
        if (!["draft", "scheduled", "released"].includes(req.status)) throw invalid("status must be draft, scheduled or released.");
        where.push(eq(s.exams.status, req.status as "draft"));
      }
      const scope = await gradableScope(ctx);
      if (scope) {
        const subj = scope.departments.length ? (await db.select({ id: s.subjects.id }).from(s.subjects).where(and(eq(s.subjects.schoolId, ctx.school.id), inArray(s.subjects.department, scope.departments)))).map((x) => x.id) : [];
        const mine: SQL[] = scope.pairs.map((x) => and(eq(s.exams.streamId, x.streamId), eq(s.exams.subjectId, x.subjectId))!);
        if (subj.length) mine.push(inArray(s.exams.subjectId, subj));
        where.push(mine.length ? or(...mine)! : eq(s.exams.id, NONE));
      }
      const [rows, [{ n }]] = await Promise.all([
        db.select().from(s.exams).where(and(...where)).orderBy(desc(s.exams.opensAt)).limit(p.limit).offset(p.offset),
        db.select({ n: count() }).from(s.exams).where(and(...where)),
      ]);
      return { exams: await examsOut(rows), page: pageInfo(p, rows.length, n) };
    },
    async getExam(req, hc) {
      const { e } = await myExam(hc, req.examId);
      const qs = await db.select().from(s.examQuestions).where(eq(s.examQuestions.examId, e.id)).orderBy(s.examQuestions.position);
      return { exam: (await examsOut([e]))[0], questions: qs.map(questionOut), attempts: await attemptsOut(eq(s.examAttempts.examId, e.id)) };
    },
    async createExam(req, hc) {
      const ctx = need(hc, "learning.teach", "Exams");
      const classId = uuid(req.classId, "class_id", true)!, subjectId = uuid(req.subjectId, "subject_id", true)!;
      if (!LOCAL.test(req.opensAt) || !LOCAL.test(req.closesAt)) throw invalid("opens_at and closes_at are Kampala times as YYYY-MM-DDTHH:MM.");
      const before = new Set((await db.select({ id: s.exams.id }).from(s.exams).where(eq(s.exams.schoolId, ctx.school.id))).map((x) => x.id));
      const note = await runAction(createExam, { pair: `${classId}|${subjectId}`, title: req.title, instructions: req.instructions ?? "", opensAt: req.opensAt, closesAt: req.closesAt, durationMin: req.durationMin, shuffle: req.shuffle });
      const e = (await db.select().from(s.exams).where(and(eq(s.exams.schoolId, ctx.school.id), eq(s.exams.streamId, classId), eq(s.exams.subjectId, subjectId)))).find((x) => !before.has(x.id));
      if (!e) throw notFound("The exam was saved but couldn't be read back.");
      return { exam: (await examsOut([e]))[0], note };
    },
    async addExamQuestion(req, hc) {
      const { e } = await myExam(hc, req.examId);
      if (!["mcq", "short"].includes(req.kind)) throw invalid("kind must be mcq or short.");
      if (req.options.some((o) => o.includes("\n"))) throw invalid("An option can't contain a line break.");
      const before = new Set((await db.select({ id: s.examQuestions.id }).from(s.examQuestions).where(eq(s.examQuestions.examId, e.id))).map((x) => x.id));
      await runAction(addQuestion, { examId: e.id, kind: req.kind, prompt: req.prompt, options: req.options.join("\n"), answer: req.answer ?? "", marks: req.marks });
      const q = (await db.select().from(s.examQuestions).where(eq(s.examQuestions.examId, e.id))).find((x) => !before.has(x.id));
      if (!q) throw notFound("The question was saved but couldn't be read back.");
      return { question: questionOut(q) };
    },
    async removeExamQuestion(req, hc) {
      const { e } = await myExam(hc, req.examId);
      const qid = uuid(req.questionId, "question_id", true)!;
      if (!(await db.query.examQuestions.findFirst({ where: and(eq(s.examQuestions.id, qid), eq(s.examQuestions.examId, e.id)) }))) throw notFound("No question with that id on this exam.");
      return { note: await runAction(removeQuestion, { examId: e.id, questionId: qid }) };
    },
    async setExamStatus(req, hc) {
      const { e } = await myExam(hc, req.examId);
      if (!["draft", "scheduled", "released"].includes(req.status)) throw invalid("status must be draft, scheduled or released.");
      const note = await runAction(setExamStatus, { examId: e.id, to: req.status });
      const now = (await db.query.exams.findFirst({ where: eq(s.exams.id, e.id) }))!;
      return { exam: (await examsOut([now]))[0], note };
    },
    async grantExtraTime(req, hc) {
      const { a } = await myAttempt(hc, req.attemptId);
      return { note: await runAction(grantExtraTime, { attemptId: a.id, minutes: req.minutes, reason: req.reason }) };
    },
    async markAttempt(req, hc) {
      const { a, e } = await myAttempt(hc, req.attemptId);
      const shorts = new Set((await db.select({ id: s.examQuestions.id }).from(s.examQuestions).where(and(eq(s.examQuestions.examId, e.id), eq(s.examQuestions.kind, "short")))).map((x) => x.id));
      const fields: Record<string, string | number> = { attemptId: a.id };
      for (const [qid, m] of Object.entries(req.marks)) {
        if (!shorts.has(qid)) throw invalid(`${qid} isn't a short-answer question on this exam.`);
        fields[`q_${qid}`] = m;
      }
      if (Object.keys(fields).length === 1) throw invalid("Give at least one mark.");
      const note = await runAction(markShort, fields);
      return { attempt: (await attemptsOut(eq(s.examAttempts.id, a.id)))[0], note };
    },
  });

  r.service(GradingService, {
    async getMarkSheet(req, hc) {
      const { ctx, term, streamId, subjectId } = await sheetCtx(hc, req.termId, req.classId, req.subjectId);
      return { rows: await sheetRows(ctx.school.id, term.id, term.yearId, streamId, subjectId), courseworkWeight: ctx.school.settings.grading.courseworkWeight, tests: testsOut(await testsOf(db, ctx.school.id, { termId: term.id, streamId, subjectId })) };
    },
    async saveMarks(req, hc) {
      const { ctx, term, streamId, subjectId } = await sheetCtx(hc, req.termId, req.classId, req.subjectId);
      if (!req.marks.length) throw invalid("Give at least one mark.");
      if (req.marks.length > 300) throw invalid("At most 300 rows at a time.");
      const tests = await testsOf(db, ctx.school.id, { termId: term.id, streamId, subjectId });
      const now = tests.length ? new Map((await sheetRows(ctx.school.id, term.id, term.yearId, streamId, subjectId)).map((x) => [x.studentId, x.coursework])) : null;
      const fields: Record<string, string | number> = { termId: term.id, streamId, subjectId, sheetTests: tests.map((x) => x.id).join(), intent: req.submit ? "submit" : "save" };
      const seen = new Set<string>();
      req.marks.forEach((m, i) => {
        const id = uuid(m.studentId, `marks[${i}].student_id`, true)!;
        if (seen.has(id)) throw invalid(`A student appears twice (marks[${i}]).`);
        seen.add(id);
        fields[`rows.${i}.studentId`] = id;
        if (now) noTypedCoursework(m.coursework, now.get(id), `marks[${i}].coursework`);
        else fields[`rows.${i}.coursework`] = score(m.coursework, `marks[${i}].coursework`);
        fields[`rows.${i}.exam`] = score(m.exam, `marks[${i}].exam`);
        Object.assign(fields, testFields(m.tests, tests, `marks[${i}].`, `rows.${i}.`));
      });
      const note = await runAction(saveScores, fields);
      return { note, rows: await sheetRows(ctx.school.id, term.id, term.yearId, streamId, subjectId) };
    },
    async importMarks(req, hc) {
      const { ctx, term, streamId, subjectId } = await sheetCtx(hc, req.termId, req.classId, req.subjectId);
      const ids = { termId: term.id, streamId, subjectId };
      if (!!req.workbook?.length === !!req.rows.length) throw invalid("Give either workbook or rows.");
      const m = await marksContext(ctx, ids);
      const v = req.workbook?.length ? await readMarksWorkbook(ctx, ids, Buffer.from(req.workbook))
        : checkMarks([[ADMISSION, NAME, ...m.columns.map((c) => c.label)], ...req.rows.map((r, i) => {
          if (m.tests.length) noTypedCoursework(r.coursework, null, `rows[${i}].coursework`);
          const t = testFields(r.tests, m.tests, `rows[${i}].`, "");
          return [r.admissionNo, r.name, ...m.columns.map((c) => (c.key === EXAM.key ? r.exam : c.key === COURSEWORK.key ? r.coursework : t[`tests.${c.key}`]))];
        })], m.learners, m.columns);
      const head = req.workbook?.length ? 0 : 1;
      const base = { problems: v.problems.map((p) => ({ row: Math.max(0, p.line - head), message: p.message })), notInFile: v.notInSheet, matched: v.marks.length };
      const rows = () => sheetRows(ctx.school.id, term.id, term.yearId, streamId, subjectId);
      if (v.problems.length) return { ...base, saved: 0, note: "Nothing was saved. Fix the rows listed and send the file again.", rows: await rows() };
      if (req.checkOnly) return { ...base, saved: 0, note: "Checked only. Nothing was saved.", rows: await rows() };
      const fields: Record<string, string | number> = { ...ids, sheetTests: m.tests.map((x) => x.id).join(), intent: req.submit ? "submit" : "save" };
      v.marks.forEach((x, i) => {
        const old = m.marks.get(x.studentId);
        fields[`rows.${i}.studentId`] = x.studentId;
        for (const c of m.columns) fields[`rows.${i}.${m.tests.some((y) => y.id === c.key) ? "tests." : ""}${c.key}`] = x.marks[c.key] ?? old?.[c.key] ?? "";
      });
      const note = await runAction(saveScores, fields);
      return { ...base, saved: Number(note.match(/\d+/)?.[0] ?? 0), note, rows: await rows() };
    },
    async publishMarks(req, hc) {
      need(hc, "grades.publish", "Publishing marks");
      const { term, streamId, subjectId } = await sheetCtx(hc, req.termId, req.classId, req.subjectId);
      return { note: await runAction(publishSheet, { termId: term.id, streamId, subjectId }) };
    },
    async correctMark(req, hc) {
      const ctx = need(hc, "grades.correct", "Correcting marks");
      const id = uuid(req.assessmentId, "assessment_id", true)!;
      if (req.reason.trim().length < 10) throw invalid("Give a reason of at least 10 characters.");
      const a = await db.query.assessments.findFirst({ where: and(eq(s.assessments.id, id), eq(s.assessments.schoolId, ctx.school.id)) });
      if (!a) throw notFound("No mark with that id.");
      const tests = await db.transaction((tx) => testsFor(tx, ctx.school.id, a));
      const made = tests.length > 0 && !!(await testMarksOf(db, tests.map((x) => x.id))).get(a.studentId);
      if (made) noTypedCoursework(req.coursework, num(a.coursework), "coursework");
      if (req.tests.length && !tests.length) throw invalid("This mark isn't made of tests. Give coursework instead.");
      const note = await runAction(correctGrade, { assessmentId: id, ...(made ? {} : { coursework: score(req.coursework, "coursework") }), exam: score(req.exam, "exam"), reason: req.reason, ...testFields(req.tests, tests, "", "") });
      const [x] = await db.select({ a: s.assessments, f: s.students.firstName, l: s.students.lastName }).from(s.assessments).innerJoin(s.students, eq(s.students.id, s.assessments.studentId))
        .where(and(eq(s.assessments.id, id), eq(s.assessments.schoolId, ctx.school.id)));
      return { note, row: { studentId: x.a.studentId, studentName: `${x.f} ${x.l}`, assessmentId: x.a.id, coursework: num(x.a.coursework), exam: num(x.a.exam), total: num(x.a.total), grade: opt(x.a.grade), status: x.a.status, tests: Object.entries((await testMarksOf(db, tests.map((y) => y.id))).get(x.a.studentId) ?? {}).map(([testId, mark]) => ({ testId, mark })) } };
    },
    async saveTest(req, hc) {
      const { ctx, term, streamId, subjectId } = await sheetCtx(hc, req.termId, req.classId, req.subjectId);
      const ids = { termId: term.id, streamId, subjectId };
      const r = await saveTest(ctx, ids, { id: uuid(req.testId, "test_id") ?? null, name: req.name, maxMark: req.maxMark, weight: req.weight, takenOn: req.takenOn || null });
      const tests = testsOut(await testsOf(db, ctx.school.id, ids));
      return { test: tests.find((x) => x.id === r.id), tests };
    },
    async deleteTest(req, hc) {
      const ctx = need(hc, "grades.enter", "Mark sheets");
      const r = await deleteTest(ctx, uuid(req.testId, "test_id", true)!);
      return { marksRemoved: r.marks, tests: testsOut(await testsOf(db, ctx.school.id, r.ids)) };
    },
    async copyTests(req, hc) {
      const { ctx, term, streamId, subjectId } = await sheetCtx(hc, req.termId, req.classId, req.subjectId);
      const ids = { termId: term.id, streamId, subjectId };
      await copyTests(ctx, ids, uuid(req.fromClassId, "from_class_id", true)!);
      return { tests: testsOut(await testsOf(db, ctx.school.id, ids)) };
    },
    async listGradeScales(_req, hc) {
      const v = await scalesView(need(hc, "grades.enter", "Grade scales"));
      return { schoolScale: { id: "", name: "", passMark: v.own.passMark, bands: v.own.scale, levelIds: [] }, scales: v.scales.map(scaleOut) };
    },
    async saveGradeScale(req, hc) {
      const ctx = need(hc, "settings.manage", "Changing grade scales");
      const id = uuid(req.scaleId, "scale_id");
      const r = await saveScale(ctx, { id: id ?? null, name: req.name, passMark: req.passMark, bands: req.bands.map((b) => ({ grade: b.grade.trim(), min: b.min, points: b.points, remark: b.remark.trim() })), levelIds: req.levelIds.map((l, i) => uuid(l, `level_ids[${i}]`, true)!) });
      const now = await db.query.schools.findFirst({ where: eq(s.schools.id, ctx.school.id), columns: { settings: true } });
      return { scale: scaleOut(now!.settings.grading.scales!.find((x) => x.id === r.id)!), regraded: r.regraded };
    },
    async deleteGradeScale(req, hc) { return deleteScale(need(hc, "settings.manage", "Changing grade scales"), uuid(req.scaleId, "scale_id", true)!); },
  });

  r.service(ReportCardService, {
    async getReportCard(req, hc) {
      const ctx = need(hc, "students.view", "Report cards");
      const studentId = uuid(req.studentId, "student_id", true)!;
      const st = await db.query.students.findFirst({ where: and(eq(s.students.id, studentId), eq(s.students.schoolId, ctx.school.id)) });
      if (!st) throw notFound("No student with that id.");
      const term = (await termsOf(ctx.school.id)).find((t) => t.id === uuid(req.termId, "term_id", true));
      if (!term) throw notFound("No term with that id.");
      const enrol = await db.query.enrolments.findFirst({ where: and(eq(s.enrolments.studentId, st.id), eq(s.enrolments.yearId, term.yearId)), orderBy: desc(s.enrolments.admittedOn) });
      if (!enrol) throw notFound("The student wasn't enrolled in that term's year.");
      const visible = await visibleStreamIds(ctx);
      if (visible && !visible.includes(enrol.streamId)) throw notFound("No student with that id.");
      const stream = (await streamsOf(ctx.school.id)).find((x) => x.id === enrol.streamId);
      if (!stream) throw notFound("The student's class isn't open on this school's plan.");
      const base = { studentId: st.id, studentName: `${st.firstName} ${st.lastName}`, studentNo: opt(st.studentNo), classId: stream.id, className: streamLabel(stream), termId: term.id };
      if (usesMarks(stream.curriculum)) {
        const { scale } = gradingFor(ctx.school.settings.grading, stream.levelId);
        const results = await classResults(ctx.school.id, stream.id, [term.id], term.yearId, scale);
        const me = results.find((x) => x.student.id === st.id);
        return {
          ...base, curriculum: "marks",
          subjects: (me?.scores ?? []).map((x) => ({ subjectName: x.subjectName, total: x.total ?? undefined, grade: gradeFor(x.total, scale)?.grade ?? "" })),
          average: me?.average ?? undefined, gpa: me?.gpa ?? undefined, position: me?.position ?? undefined, ranked: results.filter((x) => x.position != null).length,
        };
      }
      const lsc = await lscReportCard({ schoolId: ctx.school.id, studentId: st.id, streamId: stream.id, levelId: stream.levelId, term, courseworkWeight: ctx.school.settings.lsc?.courseworkWeight ?? 20 });
      return { ...base, curriculum: "lsc", subjects: [], ranked: 0, lscJson: JSON.stringify(lsc) };
    },
    async emailReportCards(req, hc) {
      need(hc, "grades.publish", "Sending report cards");
      return { note: await runAction(emailReportCards, { term: uuid(req.termId, "term_id", true), stream: uuid(req.classId, "class_id", true), confirm: req.confirm ? "yes" : undefined }) };
    },
  });
}
