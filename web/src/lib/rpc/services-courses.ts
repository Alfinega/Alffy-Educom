import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { and, desc, eq } from "drizzle-orm";
import { CourseService } from "@educom/brain/api";
import { db, schema as s } from "@/db";
import { callOf, invalid, notFound, page, pageInfo, uuid } from "./auth";
import { runAction } from "./bridge";
import { assertFeature } from "../safety";
import { ratingsFor } from "../moderation-rules";
import { ageOfStudent, studentOf } from "../wallet";
import { courseList, courseProgress, courseView, markLesson } from "../courses";
import { addLesson, createCourse, enrolClass, joinCourse, setCourseStatus } from "@/app/(app)/market/courses/actions";

const ts = (d: Date | null | undefined) => (d ? timestampFromDate(d) : undefined);
type HC = Parameters<typeof callOf>[0];
function market(hc: HC, manage = false) {
  const { ctx } = callOf(hc);
  if (!ctx.perms.has("market.use") && !(manage && ctx.perms.has("market.manage"))) throw invalid("Courses aren't open to this key's owner.");
  return ctx;
}
type Ctx = ReturnType<typeof market>;
type Listed = Awaited<ReturnType<typeof courseList>>[number];
const courseOut = (c: Listed) => ({
  id: c.id, creatorId: c.creatorId, creatorName: c.creatorName, title: c.title, description: c.description, price: BigInt(c.price), mode: c.mode, dripDays: c.dripDays,
  cohortStart: ts(c.cohortStart), ageRating: c.ageRating, status: c.status, lessons: c.lessons, learners: c.learners, joined: c.joined, lessonsDone: c.done, completedAt: ts(c.completedAt),
});
const ratingsOf = async (ctx: Ctx) => ratingsFor(ageOfStudent(await studentOf(ctx.user.id, ctx.school.id)));
async function oneCourse(ctx: Ctx, id: string) {
  const c = (await courseList(ctx, await ratingsOf(ctx))).find((x) => x.id === id);
  if (!c) throw notFound("No course with that id that this key's owner can see.");
  return courseOut(c);
}
async function detail(ctx: Ctx, id: string) {
  const v = await courseView(ctx, id);
  if (!v) throw notFound("No course with that id that this key's owner can see.");
  return { course: await oneCourse(ctx, id), lessons: v.lessons.map((l) => ({ id: l.id, position: l.position, title: l.title, opensAt: ts(l.opensAt), open: l.open, done: l.done, body: l.body ?? undefined })), joinedAt: ts(v.enrolment?.enrolledAt), certificateNo: v.enrolment?.certificateNo ?? undefined };
}

/** Courses on the developer API (C-EDU-078, D-EDU-104). Each step runs the screen's own action. */
export function courseRoutes(r: ConnectRouter) {
  r.service(CourseService, {
    async listCourses(req, hc) {
      const ctx = market(hc, true), p = page(req.page);
      const all = await courseList(ctx, await ratingsOf(ctx));
      const rows = all.slice(p.offset, p.offset + p.limit);
      return { courses: rows.map(courseOut), page: pageInfo(p, rows.length, all.length) };
    },
    async getCourse(req, hc) {
      return detail(market(hc, true), uuid(req.courseId, "course_id", true)!);
    },
    async createCourse(req, hc) {
      const ctx = market(hc);
      if (req.price < BigInt(0) || req.price > BigInt(500_000)) throw invalid("price must be 0 to 500000.");
      if (req.cohortStart && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(req.cohortStart)) throw invalid("cohort_start is Kampala time as YYYY-MM-DDTHH:MM.");
      const before = new Set((await db.select({ id: s.courses.id }).from(s.courses).where(and(eq(s.courses.schoolId, ctx.school.id), eq(s.courses.creatorId, ctx.user.id)))).map((x) => x.id));
      const note = await runAction(createCourse, { title: req.title, description: req.description, price: Number(req.price), mode: req.mode, dripDays: req.dripDays ?? 7, cohortStart: req.cohortStart ?? "", ageRating: req.ageRating ?? "all" });
      const [made] = (await db.select({ id: s.courses.id }).from(s.courses).where(and(eq(s.courses.schoolId, ctx.school.id), eq(s.courses.creatorId, ctx.user.id))).orderBy(desc(s.courses.createdAt))).filter((x) => !before.has(x.id));
      if (!made) throw notFound("The course was saved but couldn't be read back.");
      return { course: await oneCourse(ctx, made.id), note };
    },
    async addLesson(req, hc) {
      const ctx = market(hc);
      const id = uuid(req.courseId, "course_id", true)!;
      const note = await runAction(addLesson, { courseId: id, title: req.title, body: req.body });
      return { course: await detail(ctx, id), note };
    },
    async setCourseStatus(req, hc) {
      const ctx = market(hc, true);
      const id = uuid(req.courseId, "course_id", true)!;
      if (!["live", "closed"].includes(req.status)) throw invalid("status must be live or closed.");
      const note = await runAction(setCourseStatus, { courseId: id, status: req.status });
      return { course: await oneCourse(ctx, id), note };
    },
    async joinCourse(req, hc) {
      const ctx = market(hc);
      const id = uuid(req.courseId, "course_id", true)!;
      const forUserId = req.forUserId ? uuid(req.forUserId, "for_user_id", true)! : undefined;
      const note = await runAction(joinCourse, { courseId: id, ...(forUserId ? { forUserId } : {}) });
      return { course: await detail(ctx, id), note };
    },
    async markLesson(req, hc) {
      const ctx = market(hc), id = uuid(req.courseId, "course_id", true)!;
      await assertFeature(ctx.school.id, "marketplace");
      const r = await markLesson(ctx, id, uuid(req.lessonId, "lesson_id", true)!, req.done);
      return { finished: r.finished, course: await detail(ctx, id) };
    },
    async getCourseProgress(req, hc) {
      const v = await courseProgress(market(hc, true), uuid(req.courseId, "course_id", true)!);
      return { lessons: v.lessons, finished: v.finished, learners: v.rows.map((x) => ({ userId: x.userId, name: x.name, lessonsDone: x.done, percent: x.percent, lastAt: ts(x.lastAt), completedAt: ts(x.completedAt), certificateNo: x.certificateNo ?? undefined })) };
    },
    async enrolClass(req, hc) {
      const { ctx } = callOf(hc);
      if (!ctx.perms.has("market.manage")) throw invalid("Joining a class is for the school's market managers.");
      const id = uuid(req.courseId, "course_id", true)!;
      const note = await runAction(enrolClass, { courseId: id, streamId: uuid(req.streamId, "stream_id", true), ...(req.expectTotal != null ? { expect: String(req.expectTotal) } : {}) });
      return { course: await oneCourse(ctx, id), note };
    },
  });
}
