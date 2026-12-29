"use server";
import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePerm, Forbidden } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { nest, formId, optionalId, readForm, text } from "@/lib/form";
import { scoresSchema, correctionSchema } from "@/lib/validation";
import { weightedTotal, gradeFor } from "@/lib/grading";
import { gradingFor } from "@/lib/grade-scales";
import { courseworkFrom, SO_FAR } from "@/lib/class-tests";
import { copyTests, deleteTest, saveTest } from "@/lib/class-tests-admin";
import { lockSheet, saveTestMarks, testMarksOf, testsFor, testsOf } from "@/lib/class-tests-read";
import { assertTermEditable } from "@/lib/queries";
import { readMarksWorkbook } from "@/lib/marks-import";
import { getT } from "@/lib/i18n";
import { tMessage } from "@/lib/i18n-dict";
import { z } from "zod";
import { canEnterGrades, canApproveGrades } from "@/lib/scope";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";
import { onGradeCorrected, onResultsPublished } from "@/lib/notify-events";

const num = (v: number | "") => (v === "" ? null : v);

export async function saveScores(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("grades.enter");
    const raw = nest(fd) as { rows?: Record<string, unknown> } & Record<string, unknown>;
    const v = scoresSchema.parse({ ...raw, rows: Object.values(raw.rows ?? {}) });
    if (!(await canEnterGrades(ctx, v.streamId, v.subjectId))) throw new Forbidden("You can only enter marks for your own classes and subjects.");
    await assertTermEditable(v.termId, ctx.school.id);
    const [lvl] = await db.select({ id: s.levels.id, curriculum: s.levels.curriculum }).from(s.streams).innerJoin(s.levels, eq(s.levels.id, s.streams.levelId)).where(eq(s.streams.id, v.streamId));
    if (lvl?.curriculum === "lsc") throw new UserError("This class follows the Lower Secondary Curriculum. Enter its scores on Competency scores.");
    const grading = gradingFor(ctx.school.settings.grading, lvl?.id);
    const isApprover = await canApproveGrades(ctx, v.subjectId);

    // Only students enrolled in this stream this year.
    const term = (await db.query.terms.findFirst({ where: eq(s.terms.id, v.termId) }))!;
    const enrolled = new Set((await db.select({ id: s.enrolments.studentId }).from(s.enrolments)
      .where(and(eq(s.enrolments.streamId, v.streamId), eq(s.enrolments.yearId, term.yearId)))).map((r) => r.id));
    const status = v.intent === "submit" ? (grading.publishing === "auto" ? "published" : "submitted") : "draft";
    const ids = { termId: v.termId, streamId: v.streamId, subjectId: v.subjectId };

    let saved = 0;
    await db.transaction(async (tx) => {
      await lockSheet(tx, ids);
      const existing = await tx.select().from(s.assessments).where(and(
        eq(s.assessments.termId, v.termId), eq(s.assessments.subjectId, v.subjectId), inArray(s.assessments.studentId, v.rows.map((r) => r.studentId).concat("00000000-0000-0000-0000-000000000000")),
      ));
      const byStudent = new Map(existing.map((a) => [a.studentId, a]));
      const tests = await testsOf(tx, ctx.school.id, ids);
      if ((v.sheetTests ?? "") !== tests.map((x) => x.id).join()) throw new UserError("The tests on this sheet changed while you had it open. Reload the page and enter the marks again.");
      const testMarks = await testMarksOf(tx, tests.map((x) => x.id));
      for (const r of v.rows) {
        if (!enrolled.has(r.studentId)) continue;
        const prev = byStudent.get(r.studentId);
        if (prev?.status === "published") continue; // published marks change only through a correction
        if (prev?.status === "submitted" && grading.lockAfterSubmit && !isApprover) continue;
        const old = testMarks.get(r.studentId);
        const typed = tests.length ? await saveTestMarks(tx, tests, r.studentId, old ?? {}, r.tests ?? {}, ctx.user.id) : {};
        // Tests make the coursework mark. A learner with no test marks, before or now, keeps the coursework they came with.
        const cw = !tests.length ? num(r.coursework ?? "") : old || Object.keys(typed).length ? courseworkFrom(tests, typed) : prev?.coursework == null ? null : Number(prev.coursework);
        const ex = num(r.exam);
        const total = weightedTotal(cw, ex, grading.courseworkWeight);
        const values = {
          coursework: cw == null ? null : String(cw), exam: ex == null ? null : String(ex),
          total: total == null ? null : String(total), grade: gradeFor(total, grading.scale)?.grade ?? null,
          status: status as "draft", enteredBy: ctx.user.id, updatedAt: new Date(),
        };
        if (prev) await tx.update(s.assessments).set(values).where(eq(s.assessments.id, prev.id));
        else await tx.insert(s.assessments).values({ ...values, schoolId: ctx.school.id, termId: v.termId, streamId: v.streamId, subjectId: v.subjectId, studentId: r.studentId });
        saved++;
      }
      await audit(ctx, `grades.${v.intent}`, "assessment_sheet", `${v.termId}:${v.streamId}:${v.subjectId}`, { saved, status }, tx);
    });
    revalidatePath("/grading");
    return v.intent === "submit"
      ? status === "published" ? `Submitted and published ${saved} marks.` : `Submitted ${saved} marks for approval.`
      : `Saved ${saved} marks as draft.`;
  });
}

export type MarksFileState = { error?: string; note?: string; problems?: { line: number; message: string }[]; marks?: { studentId: string; marks: Record<string, number> }[]; notInSheet?: string[]; at?: number } | null;

/** Reads a filled-in Excel sheet (C-EDU-121) and hands its marks to the open mark sheet. Nothing is saved here. */
export async function readMarksFile(_: MarksFileState, fd: FormData): Promise<MarksFileState> {
  const { t } = await getT();
  let out: MarksFileState = null;
  const r = await attempt(async () => {
    const ctx = await requirePerm("grades.enter");
    const ids = readForm(fd, { termId: formId, streamId: formId, subjectId: formId });
    await assertTermEditable(ids.termId, ctx.school.id);
    const file = z.instanceof(File, { error: "Choose an Excel file (.xlsx) first." }).parse(fd.get("file"));
    if (file.size && !/\.xlsx$/i.test(file.name)) throw new UserError("Save the file as an Excel workbook (.xlsx) and try again.");
    const v = await readMarksWorkbook(ctx, ids, Buffer.from(await file.arrayBuffer()));
    out = { problems: v.problems.slice(0, 50).map((p) => ({ line: p.line, message: tMessage(t, p.message) })), marks: v.marks.map(({ studentId, marks }) => ({ studentId, marks })), notInSheet: v.notInSheet, at: Date.now() };
  });
  return r?.error ? { error: r.error } : out;
}

const testIds = { termId: formId, streamId: formId, subjectId: formId };
const whole = z.coerce.number({ error: "Enter a number." });

/** Adds a test to the sheet, or changes one (C-EDU-122). */
export async function saveClassTest(_: FormState, fd: FormData): Promise<FormState> {
  const { t } = await getT();
  return attempt(async () => {
    const ctx = await requirePerm("grades.enter");
    const { termId, streamId, subjectId, testId, name, maxMark, weight, takenOn } = readForm(fd, { ...testIds, testId: optionalId, name: text(200), maxMark: whole, weight: whole, takenOn: text(10) });
    const r = await saveTest(ctx, { termId, streamId, subjectId }, { id: testId ?? null, name, maxMark, weight, takenOn: takenOn || null }, t(SO_FAR));
    revalidatePath("/grading");
    return testId ? "Test changed." : r.kept ? "Test added. The coursework already typed is now a test of its own." : "Test added.";
  });
}

export async function deleteClassTest(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("grades.enter");
    const { testId } = readForm(fd, { testId: formId });
    const r = await deleteTest(ctx, testId);
    revalidatePath("/grading");
    return r.left ? "Test removed." : "Test removed. The coursework marks stay as they were.";
  });
}

export async function copyClassTests(_: FormState, fd: FormData): Promise<FormState> {
  const { t } = await getT();
  return attempt(async () => {
    const ctx = await requirePerm("grades.enter");
    const { fromStreamId, ...ids } = readForm(fd, { ...testIds, fromStreamId: formId });
    const r = await copyTests(ctx, ids, fromStreamId, t(SO_FAR));
    revalidatePath("/grading");
    return `Added ${r.added} tests.`;
  });
}

export async function publishSheet(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("grades.publish");
    const { termId, streamId, subjectId } = readForm(fd, { termId: formId, streamId: formId, subjectId: formId });
    if (!(await canApproveGrades(ctx, subjectId))) throw new Forbidden("Only the department's HOD or an Institution Admin can publish.");
    await assertTermEditable(termId, ctx.school.id);
    const rows = await db.update(s.assessments).set({ status: "published", updatedAt: new Date() }).where(and(
      eq(s.assessments.schoolId, ctx.school.id), eq(s.assessments.termId, termId), eq(s.assessments.streamId, streamId),
      eq(s.assessments.subjectId, subjectId), eq(s.assessments.status, "submitted"),
    )).returning({ id: s.assessments.id });
    if (!rows.length) throw new UserError("Nothing submitted to publish.");
    await audit(ctx, "grades.publish", "assessment_sheet", `${termId}:${streamId}:${subjectId}`, { count: rows.length });
    await audit(ctx, "notify.results_published", "assessment_sheet", `${termId}:${streamId}:${subjectId}`, { count: rows.length });
    await onResultsPublished(ctx, streamId, subjectId, termId);
    revalidatePath("/grading");
    return `Published ${rows.length} results.`;
  });
}

/** Decision 11: corrections after publishing need HOD or above, a reason, keep history and notify. */
export async function correctGrade(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("grades.correct");
    const v = correctionSchema.parse(nest(fd));
    const a = await db.query.assessments.findFirst({ where: and(eq(s.assessments.id, v.assessmentId), eq(s.assessments.schoolId, ctx.school.id)) });
    if (!a) throw new UserError("Result not found");
    if (a.status !== "published") throw new UserError("Only published results need a correction. Edit the sheet instead.");
    if (!(await canApproveGrades(ctx, a.subjectId))) throw new Forbidden("Corrections need the department's HOD or above.");
    await assertTermEditable(a.termId, ctx.school.id);
    const [st] = await db.select({ levelId: s.streams.levelId }).from(s.streams).where(eq(s.streams.id, a.streamId));
    const grading = gradingFor(ctx.school.settings.grading, st?.levelId);
    const ex = num(v.exam);
    const { total, grade } = await db.transaction(async (tx) => {
      // A mark made of tests is corrected on the test that was wrong (C-EDU-122).
      const tests = await testsFor(tx, ctx.school.id, a);
      const old = (await testMarksOf(tx, tests.map((x) => x.id))).get(a.studentId);
      let cw = num(v.coursework ?? ""), changed: Record<string, [number | null, number | null]> | undefined;
      if (tests.length && (old || v.tests)) {
        const typed = await saveTestMarks(tx, tests, a.studentId, old ?? {}, v.tests ?? {}, ctx.user.id);
        cw = Object.keys(typed).length || old ? courseworkFrom(tests, typed) : a.coursework == null ? null : Number(a.coursework);
        changed = Object.fromEntries(tests.filter((x) => (old?.[x.id] ?? null) !== (typed[x.id] ?? null)).map((x) => [x.name, [old?.[x.id] ?? null, typed[x.id] ?? null]]));
      } else if (v.coursework === undefined) throw new UserError("Give the coursework mark.");
      const total = weightedTotal(cw, ex, grading.courseworkWeight);
      const grade = gradeFor(total, grading.scale)?.grade ?? null;
      await tx.insert(s.gradeCorrections).values({ assessmentId: a.id, oldTotal: a.total, newTotal: total == null ? null : String(total), oldGrade: a.grade, newGrade: grade, reason: v.reason, byUserId: ctx.user.id });
      await tx.update(s.assessments).set({ coursework: cw == null ? null : String(cw), exam: ex == null ? null : String(ex), total: total == null ? null : String(total), grade, updatedAt: new Date() }).where(eq(s.assessments.id, a.id));
      await audit(ctx, "grades.correct", "assessment", a.id, { from: a.total, to: total, reason: v.reason, ...(changed ? { tests: changed } : {}) }, tx);
      await audit(ctx, "notify.grade_corrected", "student", a.studentId, { assessmentId: a.id }, tx);
      return { total, grade };
    });
    const subj = await db.query.subjects.findFirst({ where: eq(s.subjects.id, a.subjectId), columns: { name: true } });
    await onGradeCorrected(ctx, a.studentId, subj?.name ?? "a subject");
    revalidatePath("/grading");
    return `Corrected: ${a.total == null ? "–" : Number(a.total)} → ${total ?? "–"} (${grade ?? "–"}). Student and parent will be notified.`;
  });
}
