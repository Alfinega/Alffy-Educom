import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { Forbidden } from "./auth";
import { audit } from "./audit";
import { UserError } from "./errors";
import { moderate } from "./moderation";
import { canTeach, myEnrolment, teachScope } from "./learning";
import { todayUG } from "./queries";
import { members } from "./people";
import { activityRefusal, cleanParams, responseRefusal, simOf } from "./sims";

/* Simulation activities (C-EDU-082), shared by the lab pages and the developer API. */

type Activity = typeof s.simActivities.$inferSelect;

export async function createActivity(ctx: Ctx, v: { streamId: string; subjectId: string; simKey: string; params: Record<string, unknown>; instructions: string; dueOn: string | null }) {
  if (!ctx.perms.has("learning.teach")) throw new Forbidden("Only teachers set activities.");
  const stream = await db.query.streams.findFirst({ where: and(eq(s.streams.id, v.streamId), eq(s.streams.schoolId, ctx.school.id)) });
  const subject = await db.query.subjects.findFirst({ where: and(eq(s.subjects.id, v.subjectId), eq(s.subjects.schoolId, ctx.school.id)) });
  if (!stream || !subject) throw new UserError("Class or subject not found.");
  if (!(await canTeach(ctx, stream.id, subject.id))) throw new Forbidden("You can only set activities for classes and subjects you teach.");
  const refusal = activityRefusal({ simKey: v.simKey, instructions: v.instructions, dueOn: v.dueOn, today: todayUG() });
  if (refusal) throw new UserError(refusal);
  const instructions = await moderate(ctx, "sim.activity", v.instructions.trim());
  const [a] = await db.insert(s.simActivities).values({
    schoolId: ctx.school.id, streamId: stream.id, subjectId: subject.id, simKey: v.simKey, params: cleanParams(simOf(v.simKey)!, v.params),
    instructions, dueOn: v.dueOn, createdBy: ctx.user.id,
  }).returning();
  await audit(ctx, "sim.activity.create", "sim_activity", a.id, { sim: v.simKey, stream: stream.id, subject: subject.id, dueOn: v.dueOn });
  return a;
}

/** Who may see an activity: its class's students, and teachers of that class and subject (HODs and admins by scope). */
async function access(ctx: Ctx, a: Activity) {
  if (a.schoolId !== ctx.school.id) return null;
  if (ctx.perms.has("learning.teach") && (a.createdBy === ctx.user.id || (await canTeach(ctx, a.streamId, a.subjectId)))) return "teacher" as const;
  if (ctx.perms.has("learning.study") && (await myEnrolment(ctx))?.streamId === a.streamId) return "student" as const;
  return null;
}

async function activityIn(ctx: Ctx, id: string) {
  const a = await db.query.simActivities.findFirst({ where: and(eq(s.simActivities.id, id), eq(s.simActivities.schoolId, ctx.school.id)) });
  const role = a ? await access(ctx, a) : null;
  if (!a || !role) throw new UserError("Activity not found.");
  return { a, role };
}

export async function listActivities(ctx: Ctx) {
  const where = [eq(s.simActivities.schoolId, ctx.school.id)];
  if (ctx.perms.has("learning.teach")) {
    const scope = await teachScope(ctx);
    if (scope) {
      const rows = await db.select().from(s.simActivities).where(and(...where)).orderBy(desc(s.simActivities.createdAt)).limit(200);
      const mine: Activity[] = [];
      for (const r of rows) if (r.createdBy === ctx.user.id || (await canTeach(ctx, r.streamId, r.subjectId))) mine.push(r);
      return withCounts(mine.slice(0, 50), ctx);
    }
    return withCounts(await db.select().from(s.simActivities).where(and(...where)).orderBy(desc(s.simActivities.createdAt)).limit(50), ctx);
  }
  const en = ctx.perms.has("learning.study") ? await myEnrolment(ctx) : null;
  if (!en) return [];
  return withCounts(await db.select().from(s.simActivities).where(and(...where, eq(s.simActivities.streamId, en.streamId))).orderBy(desc(s.simActivities.createdAt)).limit(50), ctx);
}

async function withCounts(rows: Activity[], ctx: Ctx) {
  const resp = rows.length ? await db.select({ id: s.simResponses.activityId, userId: s.simResponses.userId }).from(s.simResponses).where(inArray(s.simResponses.activityId, rows.map((r) => r.id))) : [];
  return rows.map((a) => ({ ...a, title: simOf(a.simKey)?.title ?? a.simKey, responses: resp.filter((r) => r.id === a.id).length, answered: resp.some((r) => r.id === a.id && r.userId === ctx.user.id) }));
}

/** One activity. Teachers get every answer with the student's name; a student gets only their own. */
export async function activityView(ctx: Ctx, id: string) {
  const { a, role } = await activityIn(ctx, id);
  const rows = await db.select().from(s.simResponses).where(role === "teacher" ? eq(s.simResponses.activityId, a.id) : and(eq(s.simResponses.activityId, a.id), eq(s.simResponses.userId, ctx.user.id)));
  const names = await members(ctx.school.id, rows.map((r) => r.userId));
  return {
    activity: { ...a, title: simOf(a.simKey)?.title ?? a.simKey }, role,
    responses: rows.sort((x, y) => x.submittedAt.getTime() - y.submittedAt.getTime()).map((r) => ({ ...r, name: names.get(r.userId)?.name ?? "Student" })),
  };
}

export async function submitResponse(ctx: Ctx, id: string, v: { answer: string; params: Record<string, unknown> }) {
  const { a, role } = await activityIn(ctx, id);
  if (role !== "student") throw new Forbidden("Only students in the class answer.");
  const refusal = responseRefusal({ answer: v.answer, dueOn: a.dueOn, today: todayUG(), closed: a.closed });
  if (refusal) throw new UserError(refusal);
  const answer = await moderate(ctx, "sim.answer", v.answer.trim(), { minor: true });
  const params = cleanParams(simOf(a.simKey)!, v.params);
  const [r] = await db.insert(s.simResponses).values({ activityId: a.id, userId: ctx.user.id, params, answer })
    .onConflictDoUpdate({ target: [s.simResponses.activityId, s.simResponses.userId], set: { params, answer, submittedAt: new Date() } }).returning();
  return r;
}

export async function giveFeedback(ctx: Ctx, id: string, studentId: string, feedback: string) {
  const { a, role } = await activityIn(ctx, id);
  if (role !== "teacher") throw new Forbidden("Only the class's teachers reply.");
  const text = feedback.trim();
  if (text.length < 2 || text.length > 1000) throw new UserError("Write a reply of 2 to 1,000 characters.");
  const clean = await moderate(ctx, "sim.feedback", text);
  const [r] = await db.update(s.simResponses).set({ feedback: clean }).where(and(eq(s.simResponses.activityId, a.id), eq(s.simResponses.userId, studentId))).returning();
  if (!r) throw new UserError("That student hasn't answered yet.");
  return r;
}

export async function closeActivity(ctx: Ctx, id: string, closed: boolean) {
  const { a, role } = await activityIn(ctx, id);
  if (role !== "teacher") throw new Forbidden("Only the class's teachers close an activity.");
  const [r] = await db.update(s.simActivities).set({ closed }).where(eq(s.simActivities.id, a.id)).returning();
  await audit(ctx, closed ? "sim.activity.close" : "sim.activity.reopen", "sim_activity", a.id, {});
  return r;
}
