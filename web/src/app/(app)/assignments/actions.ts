"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { Forbidden, requirePerm } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { canTeach, isMinor, myEnrolment } from "@/lib/learning";
import { moderate } from "@/lib/moderation";
import { assertFeature } from "@/lib/safety";
import type { FormState } from "@/components/action-form";
import { onAssignmentSet, onWorkMarked, onWorkSubmitted } from "@/lib/notify-events";
import { parseRubric, rubricMax, rubricScore } from "@/lib/rubric";
import { readField, text } from "@/lib/form";
import { checkSubmission } from "@/lib/plagiarism";

const kampala = (local: string) => new Date(`${local}:00+03:00`); // form gives Kampala wall-clock time

const setSchema = z.object({
  streamId: z.uuid("Choose a class"), subjectId: z.uuid("Choose a subject"),
  title: z.string().trim().min(3, "Give it a title").max(120),
  instructions: z.string().trim().min(5, "Write the instructions").max(8000),
  dueAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose a due date and time"),
  maxScore: z.coerce.number().int().min(1).max(100),
  allowLate: z.string().optional(),
});

export async function setAssignment(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("learning.teach");
    await assertFeature(ctx.school.id, "assignments");
    const [streamId, subjectId] = readField(fd, "pair", text(80)).split("|");
    const v = setSchema.parse({ ...Object.fromEntries(fd), streamId, subjectId });
    if (!(await canTeach(ctx, v.streamId, v.subjectId))) throw new Forbidden("You can only set work for classes and subjects you teach.");
    const due = kampala(v.dueAt);
    if (due < new Date()) throw new UserError("The due date is in the past.");
    const title = await moderate(ctx, "assignment", v.title);
    const instructions = await moderate(ctx, "assignment", v.instructions);
    const parsed = parseRubric(readField(fd, "rubric", text(20_000)));
    if ("error" in parsed) throw new UserError(parsed.error);
    let rubric = parsed.rubric;
    if (rubric) rubric = { criteria: await Promise.all(rubric.criteria.map(async (c) => ({ name: await moderate(ctx, "rubric", c.name), levels: c.levels }))) };
    const maxScore = rubric ? rubricMax(rubric) : v.maxScore;
    const [a] = await db.insert(s.assignments).values({ schoolId: ctx.school.id, streamId: v.streamId, subjectId: v.subjectId, title, instructions, dueAt: due, maxScore, rubric, allowLate: v.allowLate === "on", createdBy: ctx.user.id }).returning();
    await onAssignmentSet(ctx, { streamId: a.streamId, title: a.title, dueAt: a.dueAt });
    await audit(ctx, "assignment.set", "assignment", a.id, { streamId: v.streamId, subjectId: v.subjectId });
    revalidatePath("/assignments");
    return `“${title}” set. Students in the class see it now.`;
  });
}

export async function submitWork(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("learning.study");
    await assertFeature(ctx.school.id, "assignments");
    const me = await myEnrolment(ctx);
    if (!me) throw new UserError("You're not enrolled in a class this year.");
    const a = await db.query.assignments.findFirst({ where: and(eq(s.assignments.id, z.uuid().parse(fd.get("assignmentId"))), eq(s.assignments.streamId, me.streamId)) });
    if (!a) throw new UserError("Assignment not found");
    const late = new Date() > a.dueAt;
    if (late && !a.allowLate) throw new UserError("The deadline has passed and your teacher isn't accepting late work.");
    const raw = z.string().trim().min(1, "Write your answer first").max(20000).parse(fd.get("body"));
    const body = await moderate(ctx, "assignment answer", raw, { minor: isMinor(me.student.dateOfBirth), studentId: me.student.id });
    const prev = await db.query.submissions.findFirst({ where: and(eq(s.submissions.assignmentId, a.id), eq(s.submissions.studentId, me.student.id)) });
    if (prev?.markedAt) throw new UserError("Your teacher has already marked this, so it can't be changed.");
    const [saved] = prev ? await db.update(s.submissions).set({ body, submittedAt: new Date(), late }).where(eq(s.submissions.id, prev.id)).returning()
      : await db.insert(s.submissions).values({ assignmentId: a.id, studentId: me.student.id, body, late }).returning();
    // Compared with other answers in the school; only teachers see the result (C-EDU-056).
    await checkSubmission(saved.id);
    if (!prev) await onWorkSubmitted(a.id, me.student.id);
    revalidatePath(`/assignments/${a.id}`);
    return late ? "Handed in (late)." : prev ? "Updated. You can change it until the deadline or until it's marked." : "Handed in.";
  });
}

export async function markWork(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("learning.teach");
    const sub = await db.query.submissions.findFirst({ where: eq(s.submissions.id, z.uuid().parse(fd.get("submissionId"))) });
    const a = sub && await db.query.assignments.findFirst({ where: and(eq(s.assignments.id, sub.assignmentId), eq(s.assignments.schoolId, ctx.school.id)) });
    if (!sub || !a) throw new UserError("Not found");
    if (!(await canTeach(ctx, a.streamId, a.subjectId))) throw new Forbidden();
    let picks: number[] | null = null;
    if (a.rubric) {
      // With a rubric the score is the sum of the chosen levels; a typed score is ignored.
      picks = a.rubric.criteria.map((_, i) => { const v = readField(fd, `pick-${i}`, z.string().max(10).optional()); return v == null || v === "" ? -1 : Number(v); });
      const r = rubricScore(a.rubric, picks);
      if ("error" in r) throw new UserError(r.error);
      fd.set("score", String(r.score));
    }
    const v = z.object({ score: z.coerce.number().int().min(0, "Score can't be negative").max(a.maxScore, `Out of ${a.maxScore}`), feedback: z.string().trim().max(4000).optional() }).parse(Object.fromEntries(fd));
    const feedback = v.feedback ? await moderate(ctx, "feedback", v.feedback) : null;
    await db.update(s.submissions).set({ score: v.score, feedback, rubricPicks: picks, markedBy: ctx.user.id, markedAt: new Date() }).where(eq(s.submissions.id, sub.id));
    await onWorkMarked(sub.assignmentId, sub.studentId);
    await audit(ctx, "assignment.mark", "submission", sub.id, { score: v.score });
    revalidatePath(`/assignments/${a.id}`);
    return `Marked ${v.score}/${a.maxScore}.`;
  });
}
