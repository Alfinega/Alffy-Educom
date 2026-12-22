import "server-only";
import { and, desc, eq, inArray, max, sql, type SQL } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { Forbidden } from "./auth";
import { audit } from "./audit";
import { UserError } from "./errors";
import { moderate } from "./moderation";
import { canApproveGrades, canEnterGrades, gradableScope } from "./scope";
import { matchesSearch, mayRemove, normaliseQuestion, promptKey, type BankInput } from "./question-bank-rules";

/* The school's question bank (C-EDU-068), shared by the bank page, the exam page and the developer API. */

/** Subjects whose bank this person may use: every subject for an admin, otherwise those they teach or head. null = all. */
export async function bankSubjects(ctx: Ctx): Promise<string[] | null> {
  const scope = await gradableScope(ctx);
  if (!scope) return null;
  const dept = scope.departments.length ? (await db.select({ id: s.subjects.id }).from(s.subjects).where(and(eq(s.subjects.schoolId, ctx.school.id), inArray(s.subjects.department, scope.departments)))).map((x) => x.id) : [];
  return [...new Set([...scope.pairs.map((p) => p.subjectId), ...dept])];
}

async function assertSubject(ctx: Ctx, subjectId: string) {
  const subject = await db.query.subjects.findFirst({ where: and(eq(s.subjects.id, subjectId), eq(s.subjects.schoolId, ctx.school.id)) });
  if (!subject) throw new UserError("Subject not found");
  const mine = await bankSubjects(ctx);
  if (mine && !mine.includes(subjectId)) throw new Forbidden("You can only use the question bank for subjects you teach.");
  return subject;
}

export type BankFilter = { subjectId?: string; levelId?: string; kind?: string; search?: string };

export async function listBank(ctx: Ctx, f: BankFilter) {
  const mine = await bankSubjects(ctx);
  const where: SQL[] = [eq(s.questionBankItems.schoolId, ctx.school.id)];
  if (mine) where.push(inArray(s.questionBankItems.subjectId, mine.length ? mine : ["00000000-0000-0000-0000-000000000000"]));
  if (f.subjectId) where.push(eq(s.questionBankItems.subjectId, f.subjectId));
  if (f.levelId) where.push(sql`(${s.questionBankItems.levelId} = ${f.levelId} or ${s.questionBankItems.levelId} is null)`);
  if (f.kind) where.push(eq(s.questionBankItems.kind, f.kind));
  const rows = await db.select().from(s.questionBankItems).where(and(...where)).orderBy(desc(s.questionBankItems.timesUsed), desc(s.questionBankItems.createdAt)).limit(1000);
  return f.search ? rows.filter((r) => matchesSearch(r, f.search!)) : rows;
}

/** Adds a question to the bank. The same question for the same subject is kept once. */
export async function addToBank(ctx: Ctx, v: BankInput & { subjectId: string; levelId?: string | null; topic?: string | null }) {
  await assertSubject(ctx, v.subjectId);
  if (v.levelId && !(await db.query.levels.findFirst({ where: and(eq(s.levels.id, v.levelId), eq(s.levels.schoolId, ctx.school.id)) }))) throw new UserError("Class level not found");
  const n = normaliseQuestion(v);
  if (!n.ok) throw new UserError(n.error);
  const prompt = await moderate(ctx, "question bank", n.q.prompt);
  const key = promptKey(prompt);
  const dup = await db.query.questionBankItems.findFirst({ where: and(eq(s.questionBankItems.schoolId, ctx.school.id), eq(s.questionBankItems.subjectId, v.subjectId), eq(s.questionBankItems.promptKey, key)) });
  if (dup) throw new UserError("That question is already in the bank for this subject.");
  const topic = v.topic?.trim().slice(0, 120) || null;
  const [item] = await db.insert(s.questionBankItems).values({ schoolId: ctx.school.id, subjectId: v.subjectId, levelId: v.levelId || null, topic, kind: n.q.kind, prompt, promptKey: key, options: n.q.options, answer: n.q.answer, marks: n.q.marks, createdBy: ctx.user.id }).returning();
  await audit(ctx, "bank.add", "question_bank_item", item.id);
  return item;
}

/** Copies a question already in one of the teacher's exams into the bank. */
export async function saveExamQuestionToBank(ctx: Ctx, questionId: string, topic?: string | null) {
  const [row] = await db.select({ q: s.examQuestions, e: s.exams, level: s.streams.levelId }).from(s.examQuestions).innerJoin(s.exams, eq(s.exams.id, s.examQuestions.examId)).innerJoin(s.streams, eq(s.streams.id, s.exams.streamId))
    .where(and(eq(s.examQuestions.id, questionId), eq(s.exams.schoolId, ctx.school.id)));
  if (!row || !(await canEnterGrades(ctx, row.e.streamId, row.e.subjectId))) throw new UserError("Question not found");
  const letter = row.q.kind === "mcq" && row.q.answer != null ? String.fromCharCode(65 + Number(row.q.answer)) : row.q.answer;
  return addToBank(ctx, { subjectId: row.e.subjectId, levelId: row.level, topic, kind: row.q.kind, prompt: row.q.prompt, options: row.q.options, answer: letter, marks: row.q.marks });
}

/** Copies bank questions into a draft exam, in the order given, after its existing questions. */
export async function useInExam(ctx: Ctx, examId: string, itemIds: string[]) {
  if (!itemIds.length) throw new UserError("Tick at least one question.");
  if (itemIds.length > 100) throw new UserError("At most 100 questions at a time.");
  const e = await db.query.exams.findFirst({ where: and(eq(s.exams.id, examId), eq(s.exams.schoolId, ctx.school.id)) });
  if (!e || !ctx.perms.has("learning.teach") || !(await canEnterGrades(ctx, e.streamId, e.subjectId))) throw new UserError("Exam not found");
  if (e.status !== "draft") throw new UserError("Questions can only be changed while the exam is a draft.");
  const items = await db.select().from(s.questionBankItems).where(and(eq(s.questionBankItems.schoolId, ctx.school.id), inArray(s.questionBankItems.id, itemIds)));
  if (items.length !== new Set(itemIds).size) throw new UserError("Some questions aren't in the bank.");
  if (items.some((i) => i.subjectId !== e.subjectId)) throw new UserError("Only questions for this exam's subject can be added.");
  const existing = new Set((await db.select({ p: s.examQuestions.prompt }).from(s.examQuestions).where(eq(s.examQuestions.examId, e.id))).map((x) => promptKey(x.p)));
  const fresh = itemIds.map((id) => items.find((i) => i.id === id)!).filter((i) => !existing.has(i.promptKey));
  if (!fresh.length) throw new UserError("Those questions are already in this exam.");
  await db.transaction(async (tx) => {
    const [{ n }] = await tx.select({ n: max(s.examQuestions.position) }).from(s.examQuestions).where(eq(s.examQuestions.examId, e.id));
    await tx.insert(s.examQuestions).values(fresh.map((i, k) => ({ examId: e.id, position: (n ?? 0) + k + 1, kind: i.kind, prompt: i.prompt, options: i.options, answer: i.answer, marks: i.marks })));
    await tx.update(s.questionBankItems).set({ timesUsed: sql`${s.questionBankItems.timesUsed} + 1` }).where(inArray(s.questionBankItems.id, fresh.map((i) => i.id)));
    await audit(ctx, "bank.use", "exam", e.id, { added: fresh.length }, tx);
  });
  return { added: fresh.length, skipped: itemIds.length - fresh.length, exam: e };
}

export async function removeFromBank(ctx: Ctx, itemId: string) {
  const item = await db.query.questionBankItems.findFirst({ where: and(eq(s.questionBankItems.id, itemId), eq(s.questionBankItems.schoolId, ctx.school.id)) });
  if (!item) throw new UserError("Question not found");
  await assertSubject(ctx, item.subjectId);
  if (!mayRemove({ isAuthor: item.createdBy === ctx.user.id, isApprover: await canApproveGrades(ctx, item.subjectId) })) throw new Forbidden("Only the teacher who added it, the head of department or an admin can remove it.");
  await db.delete(s.questionBankItems).where(eq(s.questionBankItems.id, item.id));
  await audit(ctx, "bank.remove", "question_bank_item", item.id);
}
