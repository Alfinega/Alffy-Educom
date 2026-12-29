import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db, schema as s, type Tx } from "@/db";
import type { Ctx } from "./auth";
import { Forbidden } from "./auth";
import { audit } from "./audit";
import { courseworkFrom, MAX_TESTS, SO_FAR, testProblem, type ClassTest, type TestInput } from "./class-tests";
import { UserError } from "./errors";
import { gradingFor } from "./grade-scales";
import { gradeFor, weightedTotal } from "./grading";
import { marksContext } from "./marks-import";
import type { SheetIds } from "./marks-sheet";
import { assertTermEditable } from "./queries";
import { canEnterGrades } from "./scope";
import { lockSheet, testMarksOf, testsOf } from "./class-tests-read";

/* Adding, changing, copying and removing the tests of one mark sheet (C-EDU-122), shared by the page and the API.
   Tests can change only while every mark on the sheet is still a draft, so nothing submitted or published ever moves. */

async function openSheet(ctx: Ctx, ids: SheetIds) {
  const m = await marksContext(ctx, ids);
  await assertTermEditable(ids.termId, ctx.school.id);
  const learners = m.learners.map((l) => l.id);
  const rowsIn = (tx: Tx) => (learners.length ? tx.select().from(s.assessments).where(and(eq(s.assessments.schoolId, ctx.school.id), eq(s.assessments.termId, ids.termId), eq(s.assessments.subjectId, ids.subjectId), inArray(s.assessments.studentId, learners))) : Promise.resolve([]));
  const draftsIn = async (tx: Tx) => {
    const rows = await rowsIn(tx);
    if (rows.some((a) => a.status !== "draft")) throw new UserError("Marks on this sheet are already submitted or published, so its tests can't change.");
    return rows;
  };
  /** Works coursework, total and letter grade out again for these learners. */
  const rework = async (tx: Tx, tests: ClassTest[], who: Set<string>) => {
    if (!tests.length || !who.size) return;
    const grading = gradingFor(ctx.school.settings.grading, m.stream.levelId);
    const marks = await testMarksOf(tx, tests.map((t) => t.id));
    for (const a of await draftsIn(tx)) {
      if (!who.has(a.studentId)) continue;
      const cw = courseworkFrom(tests, marks.get(a.studentId) ?? {});
      if (cw === (a.coursework == null ? null : Number(a.coursework))) continue;
      const total = weightedTotal(cw, a.exam == null ? null : Number(a.exam), grading.courseworkWeight);
      await tx.update(s.assessments).set({ coursework: cw == null ? null : String(cw), total: total == null ? null : String(total), grade: gradeFor(total, grading.scale)?.grade ?? null, updatedAt: new Date() }).where(eq(s.assessments.id, a.id));
    }
  };
  /** Coursework typed before the first test becomes a test of its own, so no mark is lost. */
  const keepTyped = async (tx: Tx, weight: number, name: string) => {
    const typed = (await draftsIn(tx)).filter((a) => a.coursework != null);
    if (!typed.length) return false;
    const [t] = await tx.insert(s.classTests).values({ schoolId: ctx.school.id, ...ids, name, maxMark: 100, weight, sort: 0, createdBy: ctx.user.id }).returning({ id: s.classTests.id });
    await tx.insert(s.classTestMarks).values(typed.map((a) => ({ testId: t.id, studentId: a.studentId, mark: a.coursework!, enteredBy: a.enteredBy })));
    return true;
  };
  return { m, draftsIn, rework, keepTyped };
}
const sheetKey = (ids: SheetIds) => `${ids.termId}:${ids.streamId}:${ids.subjectId}`;

/** Adds a test (no id) or changes one. */
export async function saveTest(ctx: Ctx, ids: SheetIds, input: TestInput & { id: string | null }, soFar = SO_FAR): Promise<{ id: string; kept: boolean }> {
  const { draftsIn, rework, keepTyped } = await openSheet(ctx, ids);
  const v = { name: input.name.trim().replace(/\s+/g, " "), maxMark: input.maxMark, weight: input.weight, takenOn: input.takenOn };
  return db.transaction(async (tx) => {
    await lockSheet(tx, ids);
    await draftsIn(tx);
    const tests = await testsOf(tx, ctx.school.id, ids);
    if (input.id && !tests.some((t) => t.id === input.id)) throw new UserError("That test isn't on this sheet any more. Reload the page.");
    const problem = testProblem(v, tests.filter((t) => t.id !== input.id));
    if (problem) throw new UserError(problem);
    if (input.id) {
      const marks = await testMarksOf(tx, [input.id]);
      const top = Math.max(0, ...[...marks.values()].map((x) => x[input.id!]));
      if (top > v.maxMark) throw new UserError(`Someone already has ${top} on this test, so it can't be marked out of ${v.maxMark}.`);
      await tx.update(s.classTests).set(v).where(eq(s.classTests.id, input.id));
      await rework(tx, tests.map((t) => (t.id === input.id ? { ...t, ...v } : t)), new Set(marks.keys()));
      await audit(ctx, "class_test.update", "class_test", input.id, { sheet: sheetKey(ids), from: tests.find((t) => t.id === input.id), to: v }, tx);
      return { id: input.id, kept: false };
    }
    if (tests.length >= MAX_TESTS) throw new UserError(`A sheet has up to ${MAX_TESTS} tests.`);
    let kept = false;
    if (!tests.length) {
      if (testProblem(v, [{ name: soFar }])) throw new UserError("Choose another name. The mark sheet already uses that one.");
      kept = await keepTyped(tx, v.weight, soFar);
    }
    const [t] = await tx.insert(s.classTests).values({ schoolId: ctx.school.id, ...ids, ...v, sort: tests.length + 1, createdBy: ctx.user.id }).returning({ id: s.classTests.id });
    await audit(ctx, "class_test.add", "class_test", t.id, { sheet: sheetKey(ids), ...v, keptTyped: kept }, tx);
    return { id: t.id, kept };
  });
}

/** Removes a test and its marks. When the last one goes, the coursework mark stays as it stands and can be typed again. */
export async function deleteTest(ctx: Ctx, testId: string): Promise<{ marks: number; left: number; ids: SheetIds }> {
  const t = await db.query.classTests.findFirst({ where: and(eq(s.classTests.id, testId), eq(s.classTests.schoolId, ctx.school.id)) });
  if (!t) throw new UserError("That test isn't on this sheet any more. Reload the page.");
  const ids = { termId: t.termId, streamId: t.streamId, subjectId: t.subjectId };
  const { draftsIn, rework } = await openSheet(ctx, ids);
  return db.transaction(async (tx) => {
    await lockSheet(tx, ids);
    await draftsIn(tx);
    const left = (await testsOf(tx, ctx.school.id, ids)).filter((x) => x.id !== testId);
    const gone = await testMarksOf(tx, [testId]);
    await tx.delete(s.classTests).where(eq(s.classTests.id, testId));
    await rework(tx, left, new Set(gone.keys()));
    await audit(ctx, "class_test.delete", "class_test", testId, { sheet: sheetKey(ids), name: t.name, maxMark: t.maxMark, weight: t.weight, marks: gone.size }, tx);
    return { marks: gone.size, left: left.length, ids };
  });
}

/** Sets up the same tests as another class has for this subject and term. Marks aren't copied. */
export async function copyTests(ctx: Ctx, ids: SheetIds, fromStreamId: string, soFar = SO_FAR): Promise<{ added: number }> {
  const { draftsIn, keepTyped } = await openSheet(ctx, ids);
  if (fromStreamId === ids.streamId) throw new UserError("Choose another class.");
  if (!(await canEnterGrades(ctx, fromStreamId, ids.subjectId))) throw new Forbidden("You can only enter marks for your own classes and subjects.");
  return db.transaction(async (tx) => {
    await lockSheet(tx, ids);
    await draftsIn(tx);
    if ((await testsOf(tx, ctx.school.id, ids)).length) throw new UserError("This sheet already has tests.");
    const from = (await testsOf(tx, ctx.school.id, { ...ids, streamId: fromStreamId })).filter((t) => t.name !== soFar && t.name !== SO_FAR);
    if (!from.length) throw new UserError("That class has no tests for this subject yet.");
    await keepTyped(tx, from[0].weight, soFar);
    await tx.insert(s.classTests).values(from.map((t, i) => ({ schoolId: ctx.school.id, ...ids, name: t.name, maxMark: t.maxMark, weight: t.weight, takenOn: null, sort: i + 1, createdBy: ctx.user.id })));
    await audit(ctx, "class_test.copy", "assessment_sheet", sheetKey(ids), { from: fromStreamId, tests: from.map((t) => t.name) }, tx);
    return { added: from.length };
  });
}

/** Other classes whose tests for this subject and term this person may copy. */
export async function testsElsewhere(ctx: Ctx, ids: SheetIds): Promise<{ streamId: string; tests: number }[]> {
  const rows = await db.select({ streamId: s.classTests.streamId, tests: sql<number>`count(*)::int` }).from(s.classTests)
    .where(and(eq(s.classTests.schoolId, ctx.school.id), eq(s.classTests.termId, ids.termId), eq(s.classTests.subjectId, ids.subjectId))).groupBy(s.classTests.streamId).orderBy(asc(s.classTests.streamId));
  const out = [];
  for (const r of rows) if (r.streamId !== ids.streamId && (await canEnterGrades(ctx, r.streamId, ids.subjectId))) out.push(r);
  return out;
}
