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
    await db.transaction(async (tx) => {
      for (const d of results) {
        if (d.decision === "no_results") continue;
        const already = await tx.query.enrolments.findFirst({ where: and(eq(s.enrolments.studentId, d.studentId), eq(s.enrolments.yearId, p.nextYear!.id)) });
        if (already) continue;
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
      await tx.insert(s.promotionRuns).values({ schoolId: ctx.school.id, fromYearId: p.year.id, toYearId: p.nextYear!.id, streamId, results, byUserId: ctx.user.id });
      // Decision 19: promotion is an admin bulk job, exempt from bulk limits but logged in full.
      await audit(ctx, "promotion.apply", "stream", streamId, { moved, overrides: results.filter((r) => r.override).length, results }, tx);
    });
    revalidatePath("/promotion");
    return `Applied to ${moved} students for ${p.nextYear.name}.`;
  });
}
