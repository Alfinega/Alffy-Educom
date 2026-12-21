"use server";
import { revalidatePath } from "next/cache";
import { and, count, eq, isNull, max } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { Forbidden, requirePerm } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { acceptsSave, deadline, finalScore, shuffled, windowOf } from "@/lib/exams";
import { finalizeAttempt, finalizeOverdue } from "@/lib/exam-store";
import { canTeach, myEnrolment } from "@/lib/learning";
import { moderate } from "@/lib/moderation";
import { assertFeature } from "@/lib/safety";
import type { FormState } from "@/components/action-form";
import { onExamStatus } from "@/lib/notify-events";
import { readField, text } from "@/lib/form";

const kampala = (local: string) => new Date(`${local}:00+03:00`);
const dt = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose a date and time");

async function teacherExam(examId: string) {
  const ctx = await requirePerm("learning.teach");
  const e = await db.query.exams.findFirst({ where: and(eq(s.exams.id, examId), eq(s.exams.schoolId, ctx.school.id)) });
  if (!e) throw new UserError("Exam not found");
  if (!(await canTeach(ctx, e.streamId, e.subjectId))) throw new Forbidden("You can only manage exams for classes and subjects you teach.");
  return { ctx, e };
}
const done = (id: string) => { revalidatePath("/exams"); revalidatePath(`/exams/${id}`); };

export async function createExam(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("learning.teach");
    await assertFeature(ctx.school.id, "exams");
    const [streamId, subjectId] = readField(fd, "pair", text(80)).split("|");
    const v = z.object({
      streamId: z.uuid("Choose a class"), subjectId: z.uuid("Choose a subject"), title: z.string().trim().min(3, "Give it a title").max(120),
      instructions: z.string().trim().max(4000).optional(), opensAt: dt, closesAt: dt,
      durationMin: z.coerce.number().int().min(5, "At least 5 minutes").max(300, "At most 5 hours"), shuffle: z.string().optional(),
    }).parse({ ...Object.fromEntries(fd), streamId, subjectId });
    if (!(await canTeach(ctx, v.streamId, v.subjectId))) throw new Forbidden("You can only set exams for classes and subjects you teach.");
    const opensAt = kampala(v.opensAt), closesAt = kampala(v.closesAt);
    if (closesAt <= opensAt) throw new UserError("The exam must close after it opens.");
    if ((closesAt.getTime() - opensAt.getTime()) / 60_000 < v.durationMin) throw new UserError("The window is shorter than the exam itself.");
    const [e] = await db.insert(s.exams).values({ schoolId: ctx.school.id, streamId: v.streamId, subjectId: v.subjectId, title: await moderate(ctx, "exam", v.title), instructions: v.instructions || null, opensAt, closesAt, durationMin: v.durationMin, shuffle: v.shuffle === "on", createdBy: ctx.user.id }).returning();
    await audit(ctx, "exam.create", "exam", e.id);
    revalidatePath("/exams");
    return `Draft “${e.title}” created. Add questions, then schedule it.`;
  });
}

export async function addQuestion(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const { ctx, e } = await teacherExam(z.uuid().parse(fd.get("examId")));
    if (e.status !== "draft") throw new UserError("Questions can only be changed while the exam is a draft.");
    const v = z.object({
      kind: z.enum(["mcq", "short"]), prompt: z.string().trim().min(3, "Write the question").max(4000),
      options: z.string().optional(), answer: z.string().trim().optional(), marks: z.coerce.number().int().min(1).max(50),
    }).parse(Object.fromEntries(fd));
    let options: string[] = [], answer: string | null = v.answer || null;
    if (v.kind === "mcq") {
      options = (v.options ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
      if (options.length < 2 || options.length > 6) throw new UserError("A multiple-choice question needs 2 to 6 options, one per line.");
      const letter = (v.answer ?? "").toUpperCase();
      const idx = /^[A-F]$/.test(letter) ? letter.charCodeAt(0) - 65 : -1;
      if (idx < 0 || idx >= options.length) throw new UserError("Give the right answer as a letter, e.g. B.");
      answer = String(idx);
    }
    const [{ n }] = await db.select({ n: max(s.examQuestions.position) }).from(s.examQuestions).where(eq(s.examQuestions.examId, e.id));
    await db.insert(s.examQuestions).values({ examId: e.id, position: (n ?? 0) + 1, kind: v.kind, prompt: await moderate(ctx, "exam", v.prompt), options, answer, marks: v.marks });
    done(e.id);
    return "Question added.";
  });
}

export async function removeQuestion(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const { e } = await teacherExam(z.uuid().parse(fd.get("examId")));
    if (e.status !== "draft") throw new UserError("Questions can only be changed while the exam is a draft.");
    await db.delete(s.examQuestions).where(and(eq(s.examQuestions.id, z.uuid().parse(fd.get("questionId"))), eq(s.examQuestions.examId, e.id)));
    done(e.id);
    return "Removed.";
  });
}

export async function setExamStatus(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const { ctx, e } = await teacherExam(z.uuid().parse(fd.get("examId")));
    const to = z.enum(["draft", "scheduled", "released"]).parse(fd.get("to"));
    const [{ n: qs }] = await db.select({ n: count() }).from(s.examQuestions).where(eq(s.examQuestions.examId, e.id));
    const [{ n: started }] = await db.select({ n: count() }).from(s.examAttempts).where(eq(s.examAttempts.examId, e.id));
    if (to === "scheduled") {
      if (e.status !== "draft") throw new UserError("Only a draft can be scheduled.");
      if (!qs) throw new UserError("Add at least one question first.");
      if (e.closesAt < new Date()) throw new UserError("The exam window has already passed. Create a new exam.");
    }
    if (to === "draft" && started) throw new UserError("Students have started this exam, so it can't go back to draft.");
    if (to === "released") {
      if (new Date() < e.closesAt) throw new UserError("Results can be released after the exam closes.");
      await finalizeOverdue(e.id);
      const atts = await db.select().from(s.examAttempts).where(eq(s.examAttempts.examId, e.id));
      if (atts.some((a) => !a.submittedAt)) throw new UserError("Some students are still within their disconnection grace period. Try again in a few minutes.");
      if (atts.some((a) => a.score == null)) throw new UserError("Mark every short answer before releasing results.");
    }
    await db.update(s.exams).set({ status: to }).where(eq(s.exams.id, e.id));
    await audit(ctx, `exam.${to}`, "exam", e.id);
    await onExamStatus(ctx, e.id, to);
    done(e.id);
    return { scheduled: "Scheduled. Students can start when the window opens.", draft: "Back to draft.", released: "Results released to students." }[to];
  });
}

/** Extra time when the system caused a disruption (spec 5.9). */
export async function grantExtraTime(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const a = await db.query.examAttempts.findFirst({ where: eq(s.examAttempts.id, z.uuid().parse(fd.get("attemptId"))) });
    if (!a) throw new UserError("Not found");
    const { ctx, e } = await teacherExam(a.examId);
    if (a.submittedAt) throw new UserError("Already submitted: answers can't be reopened.");
    const minutes = z.coerce.number().int().min(1).max(120).parse(fd.get("minutes"));
    const reason = z.string().trim().min(3, "Say what went wrong").parse(fd.get("reason"));
    await db.update(s.examAttempts).set({ extraMin: a.extraMin + minutes }).where(eq(s.examAttempts.id, a.id));
    await audit(ctx, "exam.extra_time", "exam_attempt", a.id, { minutes, reason });
    done(e.id);
    return `Added ${minutes} minutes.`;
  });
}

export async function markShort(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const a = await db.query.examAttempts.findFirst({ where: eq(s.examAttempts.id, z.uuid().parse(fd.get("attemptId"))) });
    if (!a) throw new UserError("Not found");
    const { ctx, e } = await teacherExam(a.examId);
    if (!a.submittedAt) throw new UserError("Wait until the student has submitted.");
    if (e.status === "released") throw new UserError("Results are already released.");
    const qs = await db.select().from(s.examQuestions).where(eq(s.examQuestions.examId, e.id));
    const manual = { ...a.manualScores };
    for (const q of qs.filter((x) => x.kind === "short")) {
      const raw = readField(fd, `q_${q.id}`, z.string().max(10).optional());
      if (raw == null || raw === "") continue;
      const m = Number(raw);
      if (!Number.isInteger(m) || m < 0 || m > q.marks) throw new UserError(`Question ${q.position} is out of ${q.marks}.`);
      manual[q.id] = m;
    }
    const score = finalScore(qs, a.answers, manual);
    await db.update(s.examAttempts).set({ manualScores: manual, score }).where(eq(s.examAttempts.id, a.id));
    await audit(ctx, "exam.mark", "exam_attempt", a.id, { score });
    done(e.id);
    return score == null ? "Saved. Some answers still need a mark." : `Saved. Total ${score}.`;
  });
}

/* ───────── Student side ───────── */

export async function startExam(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("learning.study");
    await assertFeature(ctx.school.id, "exams");
    const me = await myEnrolment(ctx);
    const e = await db.query.exams.findFirst({ where: and(eq(s.exams.id, z.uuid().parse(fd.get("examId"))), eq(s.exams.schoolId, ctx.school.id)) });
    if (!me || !e || e.streamId !== me.streamId || e.status !== "scheduled") throw new UserError("Exam not found");
    const w = windowOf(e);
    if (w !== "open") throw new UserError(w === "not_open" ? "The exam hasn't opened yet." : "The exam has closed.");
    const qs = await db.select({ id: s.examQuestions.id, position: s.examQuestions.position }).from(s.examQuestions).where(eq(s.examQuestions.examId, e.id)).orderBy(s.examQuestions.position);
    const order = (e.shuffle ? shuffled(qs, me.student.id) : qs).map((q) => q.id);
    await db.insert(s.examAttempts).values({ examId: e.id, studentId: me.student.id, order, lastSeenAt: new Date() }).onConflictDoNothing();
    await audit(ctx, "exam.start", "exam", e.id);
    revalidatePath(`/exams/${e.id}`);
    return "Started. Good luck!";
  });
}

async function myAttempt(attemptId: string) {
  const ctx = await requirePerm("learning.study");
  const me = await myEnrolment(ctx);
  const a = await db.query.examAttempts.findFirst({ where: eq(s.examAttempts.id, attemptId) });
  if (!me || !a || a.studentId !== me.student.id) throw new UserError("Not found");
  const e = (await db.query.exams.findFirst({ where: eq(s.exams.id, a.examId) }))!;
  return { ctx, a, e };
}

const answersSchema = z.record(z.string().max(64), z.string().max(10000)).refine((o) => Object.keys(o).length <= 300);

export type SaveResult = { ok: boolean; savedAt?: string; deadline?: string; submitted?: boolean; error?: string };

/** Autosave, called every 30 seconds and after changes. Saves are refused once time is up (plus grace for a dropped connection). */
export async function saveAnswers(attemptId: string, answers: Record<string, string>, focusLost: number): Promise<SaveResult> {
  try {
    const { a, e } = await myAttempt(z.uuid().parse(attemptId));
    if (a.submittedAt) return { ok: false, submitted: true, error: "Already submitted." };
    const clean = answersSchema.parse(answers);
    const valid = Object.fromEntries(Object.entries(clean).filter(([k]) => a.order.includes(k)));
    const now = new Date();
    if (!acceptsSave(e, a, now)) {
      await finalizeAttempt(a, true);
      return { ok: false, submitted: true, error: "Time is up. Your last saved answers were submitted." };
    }
    await db.update(s.examAttempts).set({ answers: valid, savedAt: now, lastSeenAt: now, focusLost: a.focusLost + z.number().catch(0).transform((n) => Math.max(0, Math.min(50, n | 0))).parse(focusLost) })
      .where(and(eq(s.examAttempts.id, a.id), isNull(s.examAttempts.submittedAt)));
    return { ok: true, savedAt: now.toISOString(), deadline: deadline(e, a).toISOString() };
  } catch (err) {
    return { ok: false, error: err instanceof UserError ? err.message : "Couldn't save. Your answers are kept on this device and will be sent when you're back online." };
  }
}

export async function submitExam(attemptId: string, answers: Record<string, string>): Promise<SaveResult> {
  try {
    const { ctx, a, e } = await myAttempt(z.uuid().parse(attemptId));
    if (a.submittedAt) return { ok: true, submitted: true };
    const clean = Object.fromEntries(Object.entries(answersSchema.parse(answers)).filter(([k]) => a.order.includes(k)));
    // Late answers (past every allowance) don't count: the last on-time save does.
    await finalizeAttempt(a, false, acceptsSave(e, a) ? clean : a.answers);
    await audit(ctx, "exam.submit", "exam_attempt", a.id);
    revalidatePath(`/exams/${e.id}`);
    return { ok: true, submitted: true };
  } catch (err) {
    return { ok: false, error: err instanceof UserError ? err.message : "Couldn't submit. Check your connection and try again; your answers are safe on this device." };
  }
}
