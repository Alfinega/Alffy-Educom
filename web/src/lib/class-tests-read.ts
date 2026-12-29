import "server-only";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema as s, type Tx } from "@/db";
import type { ClassTest } from "./class-tests";
import { UserError } from "./errors";
import type { SheetIds } from "./marks-sheet";

/* Reading the tests of a mark sheet (C-EDU-122). */

/** One change at a time on a sheet, so a test can't be added or removed while someone else's marks are being saved. */
export const lockSheet = (tx: Tx, ids: SheetIds) => tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`marks:${ids.termId}:${ids.streamId}:${ids.subjectId}`}))`);

export async function testsOf(tx: Tx | typeof db, schoolId: string, ids: SheetIds): Promise<ClassTest[]> {
  return tx.select({ id: s.classTests.id, name: s.classTests.name, maxMark: s.classTests.maxMark, weight: s.classTests.weight, takenOn: s.classTests.takenOn }).from(s.classTests)
    .where(and(eq(s.classTests.schoolId, schoolId), eq(s.classTests.termId, ids.termId), eq(s.classTests.streamId, ids.streamId), eq(s.classTests.subjectId, ids.subjectId)))
    .orderBy(asc(s.classTests.sort), asc(s.classTests.createdAt));
}

/** Marks by learner, then by test. */
export async function testMarksOf(tx: Tx | typeof db, testIds: string[]): Promise<Map<string, Record<string, number>>> {
  const out = new Map<string, Record<string, number>>();
  if (!testIds.length) return out;
  for (const r of await tx.select().from(s.classTestMarks).where(inArray(s.classTestMarks.testId, testIds))) out.set(r.studentId, { ...out.get(r.studentId), [r.testId]: Number(r.mark) });
  return out;
}

/** The tests behind one saved mark: those of the class the learner is in that year, which is the sheet it is shown on. */
export async function testsFor(tx: Tx, schoolId: string, a: { termId: string; streamId: string; subjectId: string; studentId: string }): Promise<ClassTest[]> {
  const [e] = await tx.select({ streamId: s.enrolments.streamId }).from(s.enrolments).innerJoin(s.terms, eq(s.terms.yearId, s.enrolments.yearId))
    .where(and(eq(s.terms.id, a.termId), eq(s.enrolments.studentId, a.studentId))).orderBy(desc(s.enrolments.admittedOn)).limit(1);
  const ids = { termId: a.termId, streamId: e?.streamId ?? a.streamId, subjectId: a.subjectId };
  await lockSheet(tx, ids);
  return testsOf(tx, schoolId, ids);
}

/** Saves one learner's test marks and gives back what they have now. "" clears a mark; a test that isn't mentioned keeps its mark. */
export async function saveTestMarks(tx: Tx, tests: ClassTest[], studentId: string, old: Record<string, number>, given: Record<string, number | "">, byUserId: string): Promise<Record<string, number>> {
  const now = { ...old };
  for (const [id, raw] of Object.entries(given)) {
    const t = tests.find((x) => x.id === id);
    if (!t) throw new UserError("The tests on this sheet changed while you had it open. Reload the page and enter the marks again.");
    if (raw === "") {
      if (!(id in old)) continue;
      await tx.delete(s.classTestMarks).where(and(eq(s.classTestMarks.testId, id), eq(s.classTestMarks.studentId, studentId)));
      delete now[id];
      continue;
    }
    const mark = Math.round(raw * 100) / 100;
    if (mark < 0 || mark > t.maxMark) throw new UserError(`${t.name}: ${mark} isn't between 0 and ${t.maxMark}`);
    if (old[id] === mark) continue;
    await tx.insert(s.classTestMarks).values({ testId: id, studentId, mark: String(mark), enteredBy: byUserId })
      .onConflictDoUpdate({ target: [s.classTestMarks.testId, s.classTestMarks.studentId], set: { mark: String(mark), enteredBy: byUserId, updatedAt: new Date() } });
    now[id] = mark;
  }
  return now;
}
