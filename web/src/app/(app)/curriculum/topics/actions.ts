"use server";
import { revalidatePath } from "next/cache";
import { and, eq, inArray, max, sql } from "drizzle-orm";
import { readSheet } from "read-excel-file/node";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { Forbidden, requireCtx } from "@/lib/auth";
import { canEditSubjects } from "@/lib/curriculum-access";
import { checkSheet, type Cell, type SheetError } from "@/lib/curriculum-sheet";
import { UserError } from "@/lib/errors";
import { levelsOf } from "@/lib/queries";
import { idFormSchema, outcomeFormSchema, topicFormSchema } from "@/lib/validation";
import type { FormState } from "@/components/action-form";
import { z } from "zod";

async function editor(subjectId: string) {
  const ctx = await requireCtx();
  if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
  const subject = await db.query.subjects.findFirst({ where: and(eq(s.subjects.id, subjectId), eq(s.subjects.schoolId, ctx.school.id)) });
  if (!subject) throw new UserError("Subject not found.");
  if (!canEditSubjects(ctx)(subject.department)) throw new Forbidden("Only an admin or the head of this subject's department can change its topics.");
  return { ctx, subject };
}

async function topicOf(topicId: string) {
  const ctx = await requireCtx();
  const t = await db.query.curriculumTopics.findFirst({ where: and(eq(s.curriculumTopics.id, topicId), eq(s.curriculumTopics.schoolId, ctx.school.id)) });
  if (!t) throw new UserError("Topic not found.");
  return { topic: t, ...(await editor(t.subjectId)) };
}

const done = () => revalidatePath("/curriculum/topics");

export async function saveTopic(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const v = topicFormSchema.parse(Object.fromEntries(fd));
    const { ctx } = await editor(v.subjectId);
    const level = await db.query.levels.findFirst({ where: and(eq(s.levels.id, v.levelId), eq(s.levels.schoolId, ctx.school.id)) });
    if (!level) throw new UserError("Class not found.");
    const fields = { subjectId: v.subjectId, levelId: v.levelId, term: v.term, theme: v.theme, title: v.title, competency: v.competency, periods: v.periods };
    try {
      if (v.id) {
        const { topic } = await topicOf(v.id);
        if (topic.subjectId !== v.subjectId) throw new UserError("A topic can't move to another subject.");
        await db.update(s.curriculumTopics).set(fields).where(eq(s.curriculumTopics.id, v.id));
        await audit(ctx, "curriculum.topic.update", "topic", v.id, fields);
      } else {
        const [{ n }] = await db.select({ n: max(s.curriculumTopics.sortOrder) }).from(s.curriculumTopics)
          .where(and(eq(s.curriculumTopics.subjectId, v.subjectId), eq(s.curriculumTopics.levelId, v.levelId), eq(s.curriculumTopics.term, v.term)));
        const [row] = await db.insert(s.curriculumTopics).values({ schoolId: ctx.school.id, ...fields, sortOrder: (n ?? 0) + 1 }).returning();
        await audit(ctx, "curriculum.topic.add", "topic", row.id, fields);
      }
    } catch (e) {
      if (String((e as { cause?: { code?: string } }).cause?.code ?? (e as { code?: string }).code) === "23505") throw new UserError(`${level.name} term ${v.term} already has a topic called "${v.title}".`);
      throw e;
    }
    done();
    return v.id ? "Topic saved." : `Added "${v.title}".`;
  });
}

export async function removeTopic(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const { id } = idFormSchema.parse(Object.fromEntries(fd));
    const { ctx, topic } = await topicOf(id);
    await db.delete(s.curriculumTopics).where(eq(s.curriculumTopics.id, id));
    await audit(ctx, "curriculum.topic.remove", "topic", id, { title: topic.title });
    done();
    return `Removed "${topic.title}".`;
  });
}

export async function addOutcome(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const v = outcomeFormSchema.parse(Object.fromEntries(fd));
    const { ctx } = await topicOf(v.topicId);
    const [{ n }] = await db.select({ n: max(s.learningOutcomes.sortOrder) }).from(s.learningOutcomes).where(eq(s.learningOutcomes.topicId, v.topicId));
    const [row] = await db.insert(s.learningOutcomes).values({ topicId: v.topicId, subtopic: v.subtopic, text: v.text, kinds: v.kinds, sortOrder: (n ?? 0) + 1 })
      .onConflictDoNothing().returning();
    if (!row) throw new UserError("That learning outcome is already on this topic.");
    await audit(ctx, "curriculum.outcome.add", "topic", v.topicId, { text: v.text, kinds: v.kinds });
    done();
    return "Learning outcome added.";
  });
}

export async function removeOutcome(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const { id } = idFormSchema.parse(Object.fromEntries(fd));
    const o = await db.query.learningOutcomes.findFirst({ where: eq(s.learningOutcomes.id, id) });
    if (!o) throw new UserError("Learning outcome not found.");
    const { ctx } = await topicOf(o.topicId);
    await db.delete(s.learningOutcomes).where(eq(s.learningOutcomes.id, id));
    await audit(ctx, "curriculum.outcome.remove", "topic", o.topicId, { text: o.text });
    done();
    return "Learning outcome removed.";
  });
}

export type SheetState = {
  error?: string;
  ok?: string;
  preview?: { topics: number; outcomes: number; errors: SheetError[]; sample: string[][] };
} | null;

const MAX_BYTES = 900_000;

/** Excel import: "preview" checks the sheet; "import" adds new topics, updates existing ones and adds missing outcomes. */
export async function importTopicsSheet(_: SheetState, fd: FormData): Promise<SheetState> {
  try {
    const ctx = await requireCtx();
    if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
    const can = canEditSubjects(ctx);
    const picked = z.object({
      file: z.instanceof(File, { error: "Choose an Excel file (.xlsx) first." })
        .refine((f) => f.size > 0, "Choose an Excel file (.xlsx) first.")
        .refine((f) => /\.xlsx$/i.test(f.name), "Save the file as an Excel workbook (.xlsx) and try again.")
        .refine((f) => f.size <= MAX_BYTES, "That file is over 900 KB. Split it by subject."),
      step: z.enum(["preview", "import"]).catch("preview"),
    }).safeParse({ file: fd.get("file"), step: fd.get("step") ?? undefined });
    if (!picked.success) throw new UserError(picked.error.issues[0]?.message ?? "Choose an Excel file (.xlsx) first.");
    const { file, step } = picked.data;
    let rows: Cell[][];
    try { rows = (await readSheet(Buffer.from(await file.arrayBuffer()))) as Cell[][]; }
    catch { throw new UserError("That file couldn't be read as an Excel workbook. Open it in Excel, save as .xlsx and try again."); }

    const [subjects, levels] = await Promise.all([
      db.select({ id: s.subjects.id, code: s.subjects.code, unebCode: s.subjects.unebCode, department: s.subjects.department, name: s.subjects.name }).from(s.subjects).where(eq(s.subjects.schoolId, ctx.school.id)),
      levelsOf(ctx.school.id),
    ]);
    const { topics, errors, outcomeCount } = checkSheet(rows, subjects, levels);
    const subjectById = new Map(subjects.map((x) => [x.id, x]));
    for (const t of topics) {
      const sub = subjectById.get(t.subjectId)!;
      if (!can(sub.department)) errors.push({ line: t.line, message: `you can't change ${sub.name} (another department)` });
    }
    const levelName = new Map(levels.map((l) => [l.id, l.name]));
    const preview = {
      topics: topics.length, outcomes: outcomeCount, errors: errors.sort((a, b) => a.line - b.line).slice(0, 200),
      sample: topics.slice(0, 8).map((t) => [subjectById.get(t.subjectId)!.code, levelName.get(t.levelId) ?? "", `Term ${t.term}`, t.title, `${t.outcomes.length} outcome${t.outcomes.length === 1 ? "" : "s"}`]),
    };
    if (step !== "import") return { preview };
    if (errors.length) return { preview, error: "Fix the rows with problems first. Nothing was imported." };

    const res = await db.transaction(async (tx) => {
      let added = 0, updated = 0, outcomes = 0;
      for (const t of topics) {
        const [row] = await tx.insert(s.curriculumTopics).values({
          schoolId: ctx.school.id, subjectId: t.subjectId, levelId: t.levelId, term: t.term, theme: t.theme, title: t.title, competency: t.competency, periods: t.periods,
        }).onConflictDoUpdate({
          target: [s.curriculumTopics.subjectId, s.curriculumTopics.levelId, s.curriculumTopics.term, s.curriculumTopics.title],
          set: { competency: t.competency, theme: sql`coalesce(excluded.theme, ${s.curriculumTopics.theme})`, periods: sql`coalesce(excluded.periods, ${s.curriculumTopics.periods})` },
        }).returning({ id: s.curriculumTopics.id, inserted: sql<boolean>`(xmax = 0)` });
        if (row.inserted) added++; else updated++;
        const existing = await tx.select({ n: max(s.learningOutcomes.sortOrder) }).from(s.learningOutcomes).where(eq(s.learningOutcomes.topicId, row.id));
        let order = existing[0].n ?? 0;
        const ins = await tx.insert(s.learningOutcomes).values(t.outcomes.map((o) => ({ topicId: row.id, subtopic: o.subtopic, text: o.text, kinds: o.kinds, sortOrder: ++order })))
          .onConflictDoNothing().returning({ id: s.learningOutcomes.id });
        outcomes += ins.length;
      }
      // Topics in the order of the sheet within each subject, class and term.
      const ids = await tx.select({ id: s.curriculumTopics.id, subjectId: s.curriculumTopics.subjectId, levelId: s.curriculumTopics.levelId, term: s.curriculumTopics.term, title: s.curriculumTopics.title })
        .from(s.curriculumTopics).where(and(eq(s.curriculumTopics.schoolId, ctx.school.id), inArray(s.curriculumTopics.subjectId, [...new Set(topics.map((t) => t.subjectId))])));
      for (const [i, t] of topics.entries()) {
        const r = ids.find((x) => x.subjectId === t.subjectId && x.levelId === t.levelId && x.term === t.term && x.title === t.title);
        if (r) await tx.update(s.curriculumTopics).set({ sortOrder: i + 1 }).where(eq(s.curriculumTopics.id, r.id));
      }
      await audit(ctx, "curriculum.import", "school", ctx.school.id, { file: file.name, added, updated, outcomes }, tx);
      return { added, updated, outcomes };
    });
    done();
    return { ok: `Imported: ${res.added} new topic${res.added === 1 ? "" : "s"}, ${res.updated} updated, ${res.outcomes} learning outcome${res.outcomes === 1 ? "" : "s"} added.` };
  } catch (e) {
    if (e instanceof UserError || e instanceof Forbidden) return { error: e.message };
    console.error(e);
    return { error: "Something went wrong. Nothing was imported." };
  }
}
