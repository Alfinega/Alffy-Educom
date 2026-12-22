import "server-only";
import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { opensAt } from "./course-rules";

type Ctx = { user: { id: string }; school: { id: string }; perms: { has(p: "market.manage"): boolean } };

/** Live courses the viewer may see, plus their own drafts and the ones they joined. */
export async function courseList(ctx: Ctx, ratings: string[]) {
  const rows = await db.select().from(s.courses).where(and(eq(s.courses.schoolId, ctx.school.id), inArray(s.courses.ageRating, ratings))).orderBy(desc(s.courses.createdAt)).limit(200);
  const mine = new Set((await db.select({ id: s.courseEnrolments.courseId }).from(s.courseEnrolments).where(eq(s.courseEnrolments.userId, ctx.user.id))).map((x) => x.id));
  const visible = rows.filter((c) => c.status === "live" || c.creatorId === ctx.user.id || mine.has(c.id) || ctx.perms.has("market.manage"));
  const ids = visible.map((c) => c.id);
  const [lessons, learners, names] = ids.length ? await Promise.all([
    db.select({ id: s.courseLessons.courseId, n: count() }).from(s.courseLessons).where(inArray(s.courseLessons.courseId, ids)).groupBy(s.courseLessons.courseId),
    db.select({ id: s.courseEnrolments.courseId, n: count() }).from(s.courseEnrolments).where(inArray(s.courseEnrolments.courseId, ids)).groupBy(s.courseEnrolments.courseId),
    db.select({ id: s.users.id, name: s.users.name }).from(s.users).where(inArray(s.users.id, [...new Set(visible.map((c) => c.creatorId))])),
  ]) : [[], [], []];
  return visible.map((c) => ({ ...c, price: Number(c.price), lessons: lessons.find((x) => x.id === c.id)?.n ?? 0, learners: learners.find((x) => x.id === c.id)?.n ?? 0, creatorName: names.find((x) => x.id === c.creatorId)?.name ?? "", joined: mine.has(c.id) }));
}

/** One course as the viewer sees it: lesson bodies only once joined and open (the creator and the school's market managers see them all). */
export async function courseView(ctx: Ctx, id: string, now = new Date()) {
  const c = await db.query.courses.findFirst({ where: and(eq(s.courses.id, id), eq(s.courses.schoolId, ctx.school.id)) });
  if (!c) return null;
  const [lessons, mine, [{ n }], creator] = await Promise.all([
    db.select().from(s.courseLessons).where(eq(s.courseLessons.courseId, c.id)).orderBy(asc(s.courseLessons.position)),
    db.query.courseEnrolments.findFirst({ where: and(eq(s.courseEnrolments.courseId, c.id), eq(s.courseEnrolments.userId, ctx.user.id)) }),
    db.select({ n: count() }).from(s.courseEnrolments).where(eq(s.courseEnrolments.courseId, c.id)),
    db.query.users.findFirst({ where: eq(s.users.id, c.creatorId), columns: { name: true } }),
  ]);
  const isCreator = c.creatorId === ctx.user.id, manage = ctx.perms.has("market.manage");
  if (c.status === "draft" && !isCreator && !manage) return null;
  const all = isCreator || manage;
  return {
    course: { ...c, price: Number(c.price) }, creatorName: creator?.name ?? "", isCreator, manage, enrolment: mine ?? null, learners: n,
    lessons: lessons.map((l, i) => {
      const at = mine ? opensAt(c, i, mine.enrolledAt) : c.mode === "cohort" && c.cohortStart ? opensAt(c, i, c.cohortStart) : null;
      const open = all || (!!mine && !!at && at <= now);
      return { id: l.id, position: i + 1, title: l.title, opensAt: at, open, body: open ? l.body : null };
    }),
  };
}
