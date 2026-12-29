import "server-only";
import { and, asc, count, desc, eq, inArray, isNull, max } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { randomBytes } from "node:crypto";
import { audit } from "./audit";
import { Forbidden, type Ctx as FullCtx } from "./auth";
import { UserError } from "./errors";
import { notifyMany } from "./notify-events";
import { publicName } from "./practice-rules";
import { myStudents } from "./queries";
import { certificateNo, opensAt, percentDone } from "./course-rules";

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
  const far = await progressOf(ctx.user.id, visible.filter((c) => mine.has(c.id)).map((c) => c.id));
  return visible.map((c) => ({ ...c, done: far.get(c.id)?.done ?? 0, completedAt: far.get(c.id)?.completedAt ?? null, price: Number(c.price), lessons: lessons.find((x) => x.id === c.id)?.n ?? 0, learners: learners.find((x) => x.id === c.id)?.n ?? 0, creatorName: names.find((x) => x.id === c.creatorId)?.name ?? "", joined: mine.has(c.id) }));
}

/** Lessons done and the finishing date, by course, for one person. */
async function progressOf(userId: string, courseIds: string[]) {
  if (!courseIds.length) return new Map<string, { done: number; completedAt: Date | null }>();
  const rows = await db.select({ id: s.courseEnrolments.courseId, completedAt: s.courseEnrolments.completedAt, done: count(s.courseLessonsDone.lessonId) }).from(s.courseEnrolments)
    .leftJoin(s.courseLessonsDone, eq(s.courseLessonsDone.enrolmentId, s.courseEnrolments.id)).where(and(eq(s.courseEnrolments.userId, userId), inArray(s.courseEnrolments.courseId, courseIds))).groupBy(s.courseEnrolments.id);
  return new Map(rows.map((r) => [r.id, { done: r.done, completedAt: r.completedAt }]));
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
  const done = new Set(mine ? (await db.select({ id: s.courseLessonsDone.lessonId }).from(s.courseLessonsDone).where(eq(s.courseLessonsDone.enrolmentId, mine.id))).map((x) => x.id) : []);
  return {
    course: { ...c, price: Number(c.price) }, creatorName: creator?.name ?? "", isCreator, manage, enrolment: mine ?? null, learners: n, done: done.size,
    lessons: lessons.map((l, i) => {
      const at = mine ? opensAt(c, i, mine.enrolledAt) : c.mode === "cohort" && c.cohortStart ? opensAt(c, i, c.cohortStart) : null;
      const open = all || (!!mine && !!at && at <= now);
      return { id: l.id, position: i + 1, title: l.title, opensAt: at, open, done: done.has(l.id), body: open ? l.body : null };
    }),
  };
}

/** A learner ticks a lesson as done, or unticks it. The last one finishes the course and gives the certificate, once. */
export async function markLesson(ctx: FullCtx, courseId: string, lessonId: string, done: boolean, now = new Date()) {
  const c = await db.query.courses.findFirst({ where: and(eq(s.courses.id, courseId), eq(s.courses.schoolId, ctx.school.id)) });
  const mine = c && await db.query.courseEnrolments.findFirst({ where: and(eq(s.courseEnrolments.courseId, c.id), eq(s.courseEnrolments.userId, ctx.user.id)) });
  if (!c || !mine) throw new UserError("Join the course first.");
  if (mine.completedAt) throw new UserError("You've finished this course.");
  const lessons = await db.select({ id: s.courseLessons.id }).from(s.courseLessons).where(eq(s.courseLessons.courseId, c.id)).orderBy(asc(s.courseLessons.position));
  const i = lessons.findIndex((l) => l.id === lessonId);
  if (i < 0) throw new UserError("That lesson isn't in this course.");
  if (opensAt(c, i, mine.enrolledAt) > now) throw new UserError("That lesson isn't open yet.");
  const finished = await db.transaction(async (tx) => {
    // One at a time per learner, so the last two lessons ticked together still finish the course.
    await tx.select({ id: s.courseEnrolments.id }).from(s.courseEnrolments).where(eq(s.courseEnrolments.id, mine.id)).for("update");
    if (done) await tx.insert(s.courseLessonsDone).values({ enrolmentId: mine.id, lessonId }).onConflictDoNothing();
    else await tx.delete(s.courseLessonsDone).where(and(eq(s.courseLessonsDone.enrolmentId, mine.id), eq(s.courseLessonsDone.lessonId, lessonId)));
    const [{ n }] = await tx.select({ n: count() }).from(s.courseLessonsDone).where(eq(s.courseLessonsDone.enrolmentId, mine.id));
    if (n < lessons.length) return false;
    return (await tx.update(s.courseEnrolments).set({ completedAt: now, certificateNo: certificateNo(randomBytes(10)) }).where(and(eq(s.courseEnrolments.id, mine.id), isNull(s.courseEnrolments.completedAt))).returning({ id: s.courseEnrolments.id })).length > 0;
  });
  if (finished) {
    await audit(ctx, "course.finish", "course", c.id);
    await notifyMany([ctx.user.id], { kind: "school", topic: "learning", title: `You finished ${c.title}`, body: "Your certificate is ready to print.", href: `/market/courses/${c.id}/certificate` });
  }
  return { finished };
}

/** Staff and the school's managers read learners' full names; another creator sees a first name and one initial. */
const fullNames = (ctx: FullCtx) => ctx.perms.has("learning.teach") || ctx.perms.has("market.manage");

/** For the creator and the school's managers: how far each learner is. */
export async function courseProgress(ctx: FullCtx, courseId: string) {
  const c = await db.query.courses.findFirst({ where: and(eq(s.courses.id, courseId), eq(s.courses.schoolId, ctx.school.id)) });
  if (!c) throw new UserError("Course not found");
  if (c.creatorId !== ctx.user.id && !ctx.perms.has("market.manage")) throw new Forbidden("Only the course's creator sees how learners are getting on.");
  const [[{ lessons }], rows] = await Promise.all([
    db.select({ lessons: count() }).from(s.courseLessons).where(eq(s.courseLessons.courseId, c.id)),
    db.select({ userId: s.courseEnrolments.userId, name: s.users.name, enrolledAt: s.courseEnrolments.enrolledAt, completedAt: s.courseEnrolments.completedAt, certificateNo: s.courseEnrolments.certificateNo, done: count(s.courseLessonsDone.lessonId), lastAt: max(s.courseLessonsDone.doneAt) })
      .from(s.courseEnrolments).innerJoin(s.users, eq(s.users.id, s.courseEnrolments.userId)).leftJoin(s.courseLessonsDone, eq(s.courseLessonsDone.enrolmentId, s.courseEnrolments.id))
      .where(eq(s.courseEnrolments.courseId, c.id)).groupBy(s.courseEnrolments.id, s.users.name).orderBy(asc(s.users.name)).limit(1000),
  ]);
  const full = fullNames(ctx);
  return { lessons, finished: rows.filter((r) => r.completedAt).length, rows: rows.map((r) => ({ ...r, name: full ? r.name : publicName(r.name), percent: r.completedAt ? 100 : percentDone(r.done, lessons), certificateNo: full ? r.certificateNo : null })) };
}

/** A parent's children in this course, with how far each is. */
export async function childrenIn(ctx: FullCtx, courseId: string) {
  const kids = (await myStudents(ctx.school.id, ctx.user.id)).filter((k) => k.userId && k.userId !== ctx.user.id);
  const out = [];
  for (const k of kids) { const p = (await progressOf(k.userId!, [courseId])).get(courseId); if (p) out.push({ userId: k.userId!, name: k.firstName, ...p }); }
  return out;
}

/** The certificate of a finished course, for the learner, their parent, or the staff who run the course. Null when there is none to show. */
export async function certificate(ctx: FullCtx, courseId: string, userId: string) {
  const c = await db.query.courses.findFirst({ where: and(eq(s.courses.id, courseId), eq(s.courses.schoolId, ctx.school.id)) });
  if (!c) return null;
  const may = userId === ctx.user.id || ((c.creatorId === ctx.user.id || ctx.perms.has("market.manage")) && fullNames(ctx)) || (await myStudents(ctx.school.id, ctx.user.id)).some((k) => k.userId === userId);
  if (!may) return null;
  const e = await db.query.courseEnrolments.findFirst({ where: and(eq(s.courseEnrolments.courseId, c.id), eq(s.courseEnrolments.userId, userId)) });
  if (!e?.completedAt || !e.certificateNo) return null;
  const [st, u, creator, [{ n }]] = await Promise.all([
    db.query.students.findFirst({ where: and(eq(s.students.userId, userId), eq(s.students.schoolId, ctx.school.id)), columns: { firstName: true, lastName: true } }),
    db.query.users.findFirst({ where: eq(s.users.id, userId), columns: { name: true } }), db.query.users.findFirst({ where: eq(s.users.id, c.creatorId), columns: { name: true } }),
    db.select({ n: count() }).from(s.courseLessonsDone).where(eq(s.courseLessonsDone.enrolmentId, e.id)),
  ]);
  return { learner: st ? `${st.firstName} ${st.lastName}` : (u?.name ?? ""), course: c.title, creator: creator?.name ?? "", lessons: n, finishedAt: e.completedAt, number: e.certificateNo };
}
