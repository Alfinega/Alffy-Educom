import "server-only";
import { and, avg, count, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { Forbidden } from "./auth";
import { UserError } from "./errors";
import { gradableScope } from "./scope";
import { currentTerm, streamLabel, streamsOf } from "./queries";

/* Results in 3D (C-EDU-083): average published total for each class and subject in a term, within the person's scope. */

export type Cube = { termId: string; classes: { id: string; name: string }[]; subjects: { id: string; name: string }[]; cells: { classId: string; subjectId: string; average: number; learners: number }[] };

export async function resultsCube(ctx: Ctx, termId?: string | null): Promise<Cube> {
  if (!ctx.perms.has("grades.enter") && !ctx.perms.has("analytics.view")) throw new Forbidden("Results charts are for teaching staff.");
  const term = termId ? await db.query.terms.findFirst({ where: and(eq(s.terms.id, termId), eq(s.terms.schoolId, ctx.school.id)) }) : await currentTerm(ctx.school.id);
  if (!term) throw new UserError(termId ? "Term not found." : "No term covers today. Pick a term.");
  const scope = await gradableScope(ctx);
  const rows = await db.select({ streamId: s.assessments.streamId, subjectId: s.assessments.subjectId, avg: avg(s.assessments.total), n: count(), dept: s.subjects.department, subject: s.subjects.name })
    .from(s.assessments).innerJoin(s.subjects, eq(s.subjects.id, s.assessments.subjectId))
    .where(and(eq(s.assessments.schoolId, ctx.school.id), eq(s.assessments.termId, term.id), eq(s.assessments.status, "published")))
    .groupBy(s.assessments.streamId, s.assessments.subjectId, s.subjects.department, s.subjects.name);
  const allowed = rows.filter((r) => r.avg != null && (!scope || scope.departments.includes(r.dept ?? "") || scope.pairs.some((p) => p.streamId === r.streamId && p.subjectId === r.subjectId)));
  const streams = await streamsOf(ctx.school.id);
  const classIds = [...new Set(allowed.map((r) => r.streamId))];
  const classes = streams.filter((x) => classIds.includes(x.id)).map((x) => ({ id: x.id, name: streamLabel(x) }));
  const subjects = [...new Map(allowed.map((r) => [r.subjectId, { id: r.subjectId, name: r.subject }])).values()].sort((a, b) => a.name.localeCompare(b.name));
  return { termId: term.id, classes, subjects, cells: allowed.map((r) => ({ classId: r.streamId, subjectId: r.subjectId, average: Math.round(Number(r.avg) * 10) / 10, learners: Number(r.n) })) };
}
