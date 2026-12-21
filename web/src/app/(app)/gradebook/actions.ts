"use server";
import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { Forbidden, requirePerm } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { learnersTaking, upperLevelIds } from "@/lib/gradebook";
import { lockFor, openSubmission } from "@/lib/uneb";
import { projectScore } from "@/lib/lsc-scores";
import { assertTermEditable } from "@/lib/queries";
import { canApproveGrades, canEnterGrades, gradableScope } from "@/lib/scope";
import { idFormSchema, lscReopenSchema, lscSheetFormSchema, projectFormSchema } from "@/lib/validation";
import type { FormState } from "@/components/action-form";

const done = () => { revalidatePath("/gradebook"); revalidatePath("/gradebook/projects"); revalidatePath("/gradebook/uneb-pack"); };

/** Scores of a class's counted terms lock once an admin marks them as sent to UNEB (C-EDU-025). */
async function assertNotSentToUneb(streamId: string, yearId: string, termNumber: number) {
  const lock = await lockFor(streamId, yearId, termNumber);
  if (lock) throw new UserError(`These scores were marked as sent to UNEB on ${lock.submittedAt.toISOString().slice(0, 10)}. An admin can unlock them on the UNEB pack page, with a reason.`);
}
const sqlExcluded = (col: string) => sql.raw(`excluded."${col}"`);
const str = (n: number | null) => (n == null ? null : n.toFixed(1));

async function lscStream(schoolId: string, streamId: string) {
  const [row] = await db.select({ id: s.streams.id, levelId: s.streams.levelId, curriculum: s.levels.curriculum })
    .from(s.streams).innerJoin(s.levels, eq(s.levels.id, s.streams.levelId))
    .where(and(eq(s.streams.id, streamId), eq(s.streams.schoolId, schoolId)));
  if (!row) throw new UserError("Class not found.");
  if (row.curriculum !== "lsc") throw new UserError("This class is marks-based. Use the Grading hub.");
  return row;
}

/** Save or submit a competency sheet. Published sheets don't change here: an approver reopens them first, with a reason. */
export async function saveLscSheet(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("grades.enter");
    if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
    const v = lscSheetFormSchema.parse(Object.fromEntries(fd));
    if (!(await canEnterGrades(ctx, v.streamId, v.subjectId))) throw new Forbidden("You can only enter scores for your own classes and subjects.");
    await assertTermEditable(v.termId, ctx.school.id);
    const stream = await lscStream(ctx.school.id, v.streamId);
    const term = await db.query.terms.findFirst({ where: and(eq(s.terms.id, v.termId), eq(s.terms.schoolId, ctx.school.id)) });
    const subject = await db.query.subjects.findFirst({ where: and(eq(s.subjects.id, v.subjectId), eq(s.subjects.schoolId, ctx.school.id)) });
    if (!term || !subject) throw new UserError("Term or subject not found.");
    await assertNotSentToUneb(stream.id, term.yearId, term.number);
    const topics = new Set((await db.select({ id: s.curriculumTopics.id }).from(s.curriculumTopics).where(and(
      eq(s.curriculumTopics.subjectId, subject.id), eq(s.curriculumTopics.levelId, stream.levelId), eq(s.curriculumTopics.term, term.number),
    ))).map((t) => t.id));
    const learners = new Set((await learnersTaking(ctx.school.id, stream.id, term.yearId, stream.levelId, subject)).map((l) => l.id));
    const existing = await db.query.lscSheets.findFirst({ where: and(eq(s.lscSheets.termId, v.termId), eq(s.lscSheets.streamId, v.streamId), eq(s.lscSheets.subjectId, v.subjectId)) });
    if (existing?.status === "published") throw new UserError("These scores are published. Reopen the sheet for correction first.");
    const isApprover = await canApproveGrades(ctx, subject.id);
    if (existing?.status === "submitted" && ctx.school.settings.grading.lockAfterSubmit && !isApprover) throw new UserError("These scores were submitted and wait for the HOD. Ask them to send it back if something is wrong.");
    const status = v.intent === "submit" ? (ctx.school.settings.grading.publishing === "auto" ? "published" : "submitted") : "draft";
    const cells = v.cells.filter((c) => learners.has(c.studentId) && topics.has(c.topicId));
    const notes = v.notes.filter((n) => learners.has(n.studentId));
    const scored = cells.filter((c) => c.score != null).length;

    await db.transaction(async (tx) => {
      const [sheet] = existing
        ? await tx.update(s.lscSheets).set({ status, updatedBy: ctx.user.id, updatedAt: new Date(), publishedAt: status === "published" ? new Date() : null }).where(eq(s.lscSheets.id, existing.id)).returning()
        : await tx.insert(s.lscSheets).values({ schoolId: ctx.school.id, termId: v.termId, streamId: v.streamId, subjectId: v.subjectId, status, updatedBy: ctx.user.id, publishedAt: status === "published" ? new Date() : null }).returning();
      const clear = cells.filter((c) => c.score == null);
      for (const c of clear) await tx.delete(s.competencyScores).where(and(eq(s.competencyScores.sheetId, sheet.id), eq(s.competencyScores.topicId, c.topicId), eq(s.competencyScores.studentId, c.studentId)));
      const put = cells.filter((c) => c.score != null);
      if (put.length) await tx.insert(s.competencyScores).values(put.map((c) => ({ schoolId: ctx.school.id, sheetId: sheet.id, topicId: c.topicId, studentId: c.studentId, score: str(c.score)!, enteredBy: ctx.user.id })))
        .onConflictDoUpdate({ target: [s.competencyScores.sheetId, s.competencyScores.topicId, s.competencyScores.studentId], set: { score: sqlExcluded("score"), enteredBy: ctx.user.id, updatedAt: new Date() } });
      if (notes.length) await tx.insert(s.lscSubjectNotes).values(notes.map((n) => ({ sheetId: sheet.id, studentId: n.studentId, genericSkills: n.genericSkills, remark: n.remark, endOfYear: str(n.endOfYear) })))
        .onConflictDoUpdate({ target: [s.lscSubjectNotes.sheetId, s.lscSubjectNotes.studentId], set: { genericSkills: sqlExcluded("generic_skills"), remark: sqlExcluded("remark"), endOfYear: sqlExcluded("end_of_year"), updatedAt: new Date() } });
      await audit(ctx, `competency.${v.intent}`, "lsc_sheet", sheet.id, { scored, status }, tx);
    });
    done();
    if (v.intent === "save") return `Saved ${scored} score${scored === 1 ? "" : "s"} as a draft.`;
    return status === "published" ? `Submitted and published ${scored} scores.` : `Submitted ${scored} scores for the HOD to publish.`;
  });
}

export async function publishLscSheet(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("grades.publish");
    const { id } = idFormSchema.parse(Object.fromEntries(fd));
    const sheet = await db.query.lscSheets.findFirst({ where: and(eq(s.lscSheets.id, id), eq(s.lscSheets.schoolId, ctx.school.id)) });
    if (!sheet) throw new UserError("Sheet not found.");
    if (!(await canApproveGrades(ctx, sheet.subjectId))) throw new Forbidden("Only the department's HOD or an admin can publish.");
    await assertTermEditable(sheet.termId, ctx.school.id);
    if (sheet.status !== "submitted") throw new UserError(sheet.status === "published" ? "Already published." : "Nothing submitted to publish yet.");
    await db.update(s.lscSheets).set({ status: "published", publishedAt: new Date(), updatedBy: ctx.user.id, updatedAt: new Date() }).where(eq(s.lscSheets.id, id));
    await audit(ctx, "competency.publish", "lsc_sheet", id, {});
    done();
    return "Published. Learners and parents will see these scores on the report card.";
  });
}

/** Send a submitted or published sheet back to draft so it can be corrected. Needs the approver and a reason. */
export async function reopenLscSheet(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("grades.publish");
    const v = lscReopenSchema.parse(Object.fromEntries(fd));
    const sheet = await db.query.lscSheets.findFirst({ where: and(eq(s.lscSheets.id, v.sheetId), eq(s.lscSheets.schoolId, ctx.school.id)) });
    if (!sheet) throw new UserError("Sheet not found.");
    if (!(await canApproveGrades(ctx, sheet.subjectId))) throw new Forbidden("Only the department's HOD or an admin can reopen scores.");
    await assertTermEditable(sheet.termId, ctx.school.id);
    if (sheet.status === "draft") throw new UserError("This sheet is already open.");
    const sheetTerm = await db.query.terms.findFirst({ where: eq(s.terms.id, sheet.termId) });
    if (sheetTerm) await assertNotSentToUneb(sheet.streamId, sheetTerm.yearId, sheetTerm.number);
    await db.update(s.lscSheets).set({ status: "draft", publishedAt: null, updatedBy: ctx.user.id, updatedAt: new Date() }).where(eq(s.lscSheets.id, sheet.id));
    await audit(ctx, "competency.reopen", "lsc_sheet", sheet.id, { from: sheet.status, reason: v.reason });
    done();
    return "Reopened for correction. Submit it again when it's right.";
  });
}

/** Who may record a project for a learner in a stream: anyone who grades any subject there, or an admin. */
async function canRecordProjects(ctx: Awaited<ReturnType<typeof requirePerm>>, streamId: string) {
  const scope = await gradableScope(ctx);
  return !scope || scope.departments.length > 0 || scope.pairs.some((p) => p.streamId === streamId);
}

async function learnerStream(schoolId: string, studentId: string, termId: string) {
  const term = await db.query.terms.findFirst({ where: and(eq(s.terms.id, termId), eq(s.terms.schoolId, schoolId)) });
  if (!term) throw new UserError("Term not found.");
  const [row] = await db.select({ streamId: s.enrolments.streamId, levelId: s.streams.levelId, curriculum: s.levels.curriculum, stage: s.levels.stage })
    .from(s.enrolments).innerJoin(s.streams, eq(s.streams.id, s.enrolments.streamId)).innerJoin(s.levels, eq(s.levels.id, s.streams.levelId))
    .where(and(eq(s.enrolments.studentId, studentId), eq(s.enrolments.yearId, term.yearId), eq(s.enrolments.schoolId, schoolId)));
  if (!row) throw new UserError("This learner isn't in a class in that term's year.");
  return { ...row, yearId: term.yearId };
}

/** A learner's UNEB project locks with their class's UNEB mark for the year the project was done in. */
async function assertProjectsOpen(studentId: string, termId: string, schoolId: string) {
  const where = await learnerStream(schoolId, studentId, termId);
  const lock = await openSubmission(where.streamId, where.yearId);
  if (lock) throw new UserError(`This learner's UNEB project was marked as sent to UNEB on ${lock.submittedAt.toISOString().slice(0, 10)}. An admin can unlock it on the UNEB pack page, with a reason.`);
}

export async function saveProject(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("grades.enter");
    if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
    const v = projectFormSchema.parse(Object.fromEntries(fd));
    await assertTermEditable(v.termId, ctx.school.id);
    const where = await learnerStream(ctx.school.id, v.studentId, v.termId);
    if (where.curriculum !== "lsc") throw new UserError("Projects are recorded for Lower Secondary Curriculum classes.");
    if (!(await canRecordProjects(ctx, where.streamId))) throw new Forbidden("You can only record projects for learners in your own classes.");
    if (v.subjectId && !(await db.query.subjects.findFirst({ where: and(eq(s.subjects.id, v.subjectId), eq(s.subjects.schoolId, ctx.school.id)) }))) throw new UserError("Subject not found.");
    if (v.forUneb && !(await upperLevelIds(ctx.school.id)).has(where.levelId)) throw new UserError("Only an S3 or S4 project can be the one sent to UNEB.");
    const before = v.id ? await db.query.learnerProjects.findFirst({ where: and(eq(s.learnerProjects.id, v.id), eq(s.learnerProjects.schoolId, ctx.school.id)) }) : null;
    const unebProject = await db.query.learnerProjects.findFirst({ where: and(eq(s.learnerProjects.studentId, v.studentId), eq(s.learnerProjects.forUneb, true)) });
    if (v.forUneb || before?.forUneb) {
      await assertProjectsOpen(v.studentId, v.termId, ctx.school.id);
      if (unebProject && unebProject.termId !== v.termId) await assertProjectsOpen(v.studentId, unebProject.termId, ctx.school.id);
    }
    const score = projectScore(v);
    const fields = { termId: v.termId, subjectId: v.subjectId, title: v.title, implementation: v.implementation?.toFixed(1) ?? null, reporting: v.reporting?.toFixed(1) ?? null, dissemination: v.dissemination?.toFixed(1) ?? null, score: score?.toFixed(1) ?? null, forUneb: v.forUneb };
    await db.transaction(async (tx) => {
      if (v.forUneb) await tx.update(s.learnerProjects).set({ forUneb: false }).where(and(eq(s.learnerProjects.studentId, v.studentId), eq(s.learnerProjects.forUneb, true)));
      if (v.id) {
        const p = await tx.query.learnerProjects.findFirst({ where: and(eq(s.learnerProjects.id, v.id), eq(s.learnerProjects.schoolId, ctx.school.id), eq(s.learnerProjects.studentId, v.studentId)) });
        if (!p) throw new UserError("Project not found.");
        await tx.update(s.learnerProjects).set({ ...fields, enteredBy: ctx.user.id }).where(eq(s.learnerProjects.id, v.id));
        await audit(ctx, "project.update", "student", v.studentId, { ...fields, projectId: v.id }, tx);
      } else {
        const [p] = await tx.insert(s.learnerProjects).values({ schoolId: ctx.school.id, studentId: v.studentId, ...fields, enteredBy: ctx.user.id }).returning({ id: s.learnerProjects.id });
        await audit(ctx, "project.add", "student", v.studentId, { ...fields, projectId: p.id }, tx);
      }
    });
    done();
    return `${v.id ? "Saved" : "Added"} "${v.title}"${score != null ? `, score ${score.toFixed(1)}` : ""}${v.forUneb ? ", marked for UNEB" : ""}.`;
  });
}

export async function removeProject(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("grades.enter");
    if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
    const { id } = idFormSchema.parse(Object.fromEntries(fd));
    const p = await db.query.learnerProjects.findFirst({ where: and(eq(s.learnerProjects.id, id), eq(s.learnerProjects.schoolId, ctx.school.id)) });
    if (!p) throw new UserError("Project not found.");
    await assertTermEditable(p.termId, ctx.school.id);
    const where = await learnerStream(ctx.school.id, p.studentId, p.termId);
    if (!(await canRecordProjects(ctx, where.streamId))) throw new Forbidden("You can only change projects for learners in your own classes.");
    if (p.forUneb) await assertProjectsOpen(p.studentId, p.termId, ctx.school.id);
    await db.delete(s.learnerProjects).where(eq(s.learnerProjects.id, id));
    await audit(ctx, "project.remove", "student", p.studentId, { title: p.title });
    done();
    return `Removed "${p.title}".`;
  });
}

