"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { proposePromotion } from "@/lib/promotion";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";
import { formId, readField } from "@/lib/form";
import { z } from "zod";
import { lscPromotionFormSchema, resitFormSchema } from "@/lib/validation";

const DECISIONS = ["promote", "repeat", "graduate"] as const;

export async function applyPromotion(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("promotion.run");
    const streamId = readField(fd, "streamId", formId);
    const p = await proposePromotion(ctx.school.id, streamId, ctx.school.settings);
    if (!p) throw new UserError("Class or active year not found");
    if (!p.nextYear) throw new UserError("Create next academic year in Settings before promoting.");
    const repeatStreamId = p.stream.id;
    let moved = 0;
    const results = p.decisions.map((d) => {
      const chosen = readField(fd, `decision.${d.studentId}`, z.enum(DECISIONS).optional().catch(undefined));
      if (!chosen || chosen === d.decision) return d;
      // A carried list only means something on a promotion.
      const { carried, ...rest } = d;
      return { ...rest, decision: chosen, override: true, ...(chosen === "promote" && carried ? { carried } : {}) };
    });
    const done = new Set<string>();
    await db.transaction(async (tx) => {
      for (const d of results) {
        if (d.decision === "no_results") continue;
        const already = await tx.query.enrolments.findFirst({ where: and(eq(s.enrolments.studentId, d.studentId), eq(s.enrolments.yearId, p.nextYear!.id)) });
        if (already) { done.add(d.studentId); continue; }
        const status = d.decision === "promote" ? "promoted" : d.decision === "repeat" ? "repeated" : "graduated";
        await tx.update(s.enrolments).set({ status }).where(and(eq(s.enrolments.studentId, d.studentId), eq(s.enrolments.yearId, p.year.id)));
        if (d.decision === "graduate") {
          await tx.update(s.students).set({ status: "graduated" }).where(eq(s.students.id, d.studentId));
          // Graduates move into the alumni directory (decision 4).
          await tx.insert(s.alumni).values({ studentId: d.studentId, schoolId: ctx.school.id, graduatedYear: p.year.name }).onConflictDoNothing();
        } else {
          const to = d.decision === "promote" ? p.target?.id : repeatStreamId;
          if (!to) throw new UserError("There is no next class to promote into. Mark the level as final or add the next level.");
          await tx.insert(s.enrolments).values({ schoolId: ctx.school.id, studentId: d.studentId, yearId: p.nextYear!.id, streamId: to, admittedOn: p.nextYear!.startsOn });
        }
        moved++;
      }
      const [run] = await tx.insert(s.promotionRuns).values({ schoolId: ctx.school.id, fromYearId: p.year.id, toYearId: p.nextYear!.id, streamId, results, byUserId: ctx.user.id }).returning({ id: s.promotionRuns.id });
      // Carried subjects become resits to follow up next year (R-EDU-016).
      const resitRows = results.filter((d) => d.decision === "promote" && d.carried?.length && !done.has(d.studentId))
        .flatMap((d) => d.carried!.map((subjectName) => ({ schoolId: ctx.school.id, studentId: d.studentId, subjectName, fromYearId: p.year.id, toYearId: p.nextYear!.id, runId: run.id })));
      if (resitRows.length) await tx.insert(s.resits).values(resitRows).onConflictDoNothing();
      // Decision 19: promotion is an admin bulk job, exempt from bulk limits but logged in full.
      await audit(ctx, "promotion.apply", "stream", streamId, { moved, overrides: results.filter((r) => r.override).length, resits: resitRows.length, results }, tx);
    });
    revalidatePath("/promotion");
    return `Applied to ${moved} students for ${p.nextYear.name}.`;
  });
}

/** Settings > Promotion rules for classes on the Lower Secondary Curriculum (C-EDU-031). */
export async function saveLscPromotion(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const v = lscPromotionFormSchema.parse(Object.fromEntries(fd));
    const lsc = { rule: v.lscRule, minLevel: v.lscMinLevel, maxBasicSubjects: v.lscMaxBasic, requireProject: v.lscRequireProject };
    const settings = { ...ctx.school.settings, promotion: { ...ctx.school.settings.promotion, lsc } };
    await db.update(s.schools).set({ settings }).where(eq(s.schools.id, ctx.school.id));
    await audit(ctx, "settings.update", "school", ctx.school.id, { section: "promotion.lsc", before: ctx.school.settings.promotion.lsc ?? null, after: lsc });
    revalidatePath("/settings");
    revalidatePath("/promotion");
    return "New-curriculum promotion rules saved.";
  });
}

/** Mark a carried subject's resit as passed, failed or waived (R-EDU-016). */
export async function resolveResit(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("promotion.run");
    const v = resitFormSchema.parse(Object.fromEntries(fd));
    const [row] = await db.update(s.resits).set({ status: v.status, note: v.note, resolvedBy: ctx.user.id, resolvedAt: new Date() })
      .where(and(eq(s.resits.id, v.id), eq(s.resits.schoolId, ctx.school.id))).returning({ id: s.resits.id, studentId: s.resits.studentId, subjectName: s.resits.subjectName });
    if (!row) throw new UserError("That resit wasn't found.");
    await audit(ctx, "resit.resolve", "student", row.studentId, { resitId: row.id, subject: row.subjectName, status: v.status, note: v.note });
    revalidatePath("/promotion/resits");
    return `Marked ${row.subjectName} as ${v.status}.`;
  });
}
