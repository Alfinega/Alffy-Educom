import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { OFFERED_STAGES, subjectOffered } from "./onboarding-plan";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { canEnterGrades, gradableScope } from "./scope";
import { activeYear } from "./queries";

/** Teachers set work only for the classes and subjects they teach (HODs: their department, admins: all). */
export async function canTeach(ctx: Ctx, streamId: string, subjectId: string) {
  return ctx.perms.has("learning.teach") && canEnterGrades(ctx, streamId, subjectId);
}
export const teachScope = gradableScope;

/** The signed-in student and their class this year. */
export async function myEnrolment(ctx: Ctx) {
  const st = await db.query.students.findFirst({ where: and(eq(s.students.userId, ctx.user.id), eq(s.students.schoolId, ctx.school.id)) });
  if (!st) return null;
  const year = await activeYear(ctx.school.id);
  const en = year ? await db.query.enrolments.findFirst({ where: and(eq(s.enrolments.studentId, st.id), eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active")) }) : undefined;
  return en ? { student: st, streamId: en.streamId } : null;
}

export const isMinor = (dob: string) => {
  const d = new Date(dob), now = new Date();
  return now.getFullYear() - d.getFullYear() - (now < new Date(now.getFullYear(), d.getMonth(), d.getDate()) ? 1 : 0) < 18;
};

/** Class + subject pairs a teacher may set work for, with names, for pickers. */
export async function teachOptions(ctx: Ctx) {
  const [scope, streams, subjects] = await Promise.all([
    teachScope(ctx),
    db.select({ id: s.streams.id, name: s.streams.name, level: s.levels.name, sort: s.levels.sortOrder }).from(s.streams).innerJoin(s.levels, eq(s.levels.id, s.streams.levelId)).where(and(eq(s.streams.schoolId, ctx.school.id), inArray(s.levels.stage, [...OFFERED_STAGES]))),
    db.select().from(s.subjects).where(eq(s.subjects.schoolId, ctx.school.id)).then((r) => r.filter((x) => subjectOffered(x.stages))),
  ]);
  const ok = (streamId: string, subjectId: string, dept: string) =>
    !scope || scope.departments.includes(dept) || scope.pairs.some((p) => p.streamId === streamId && p.subjectId === subjectId);
  const streamName = (id: string) => { const x = streams.find((y) => y.id === id); return x ? `${x.level} ${x.name}` : "?"; };
  const subjectName = (id: string) => subjects.find((x) => x.id === id)?.name ?? "?";
  const pairs = streams.sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name))
    .flatMap((st) => subjects.filter((sb) => ok(st.id, sb.id, sb.department)).map((sb) => ({ value: `${st.id}|${sb.id}`, label: `${st.level} ${st.name} · ${sb.name}`, streamId: st.id, subjectId: sb.id })));
  return { pairs, streamName, subjectName };
}
