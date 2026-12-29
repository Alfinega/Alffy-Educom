"use server";
import { revalidatePath } from "next/cache";
import { and, eq, inArray, max, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { Forbidden, requirePerm } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { formatUGX } from "@/lib/money";
import { moderate } from "@/lib/moderation";
import { assertFeature } from "@/lib/safety";
import { feeOf, spendCheck } from "@/lib/community-rules";
import { ageOfStudent, balanceOf, ensureWallet, lockWallet, post, spentToday, studentOf } from "@/lib/wallet";
import { myStudents } from "@/lib/queries";
import type { FormState } from "@/components/action-form";
import { readField, text } from "@/lib/form";
import { markLesson } from "@/lib/courses";
import { AGE_RATINGS, ratingAllows } from "@/lib/moderation-rules";
import { LESSON_MAX, MAX_LESSONS, courseRefusal, joinRefusal } from "@/lib/course-rules";

const done = (id?: string) => { revalidatePath("/market/courses"); revalidatePath("/wallet"); if (id) revalidatePath(`/market/courses/${id}`); };
const kampala = (v: string) => new Date(`${v}:00+03:00`);

async function courseCtx() {
  const ctx = await requirePerm("market.use");
  await assertFeature(ctx.school.id, "marketplace");
  return ctx;
}
async function myCourse(ctx: Awaited<ReturnType<typeof courseCtx>>, id: string, manageToo = false) {
  const c = await db.query.courses.findFirst({ where: and(eq(s.courses.id, id), eq(s.courses.schoolId, ctx.school.id)) });
  if (!c) throw new UserError("Course not found");
  if (c.creatorId !== ctx.user.id && !(manageToo && ctx.perms.has("market.manage"))) throw new Forbidden("Only the course's creator can change it.");
  return c;
}

/** An adult writes a new course; it stays a draft until they publish it. */
export async function createCourse(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await courseCtx();
    const st = await studentOf(ctx.user.id, ctx.school.id);
    const age = ageOfStudent(st);
    if (age != null && age < 18) throw new UserError("Students under 18 can't run courses.");
    const v = z.object({
      title: z.string().trim().min(3, "Give it a title").max(120), description: z.string().trim().min(10, "Say what learners get").max(2000),
      price: z.coerce.number().int("Whole shillings only"), mode: z.string(), dripDays: z.coerce.number().int().catch(7).default(7),
      cohortStart: z.string().optional(), ageRating: z.enum(AGE_RATINGS).catch("all").default("all"),
    }).parse(Object.fromEntries(fd));
    const cohortStart = v.mode === "cohort" && v.cohortStart && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v.cohortStart) ? kampala(v.cohortStart) : null;
    const why = courseRefusal({ price: v.price, mode: v.mode, dripDays: v.dripDays, cohortStart });
    if (why) throw new UserError(why);
    const title = await moderate(ctx, "course", v.title), description = await moderate(ctx, "course", v.description);
    const [c] = await db.insert(s.courses).values({ schoolId: ctx.school.id, creatorId: ctx.user.id, title, description, price: v.price, mode: v.mode, dripDays: v.mode === "self_paced" ? 7 : v.dripDays, cohortStart, ageRating: v.ageRating }).returning();
    await audit(ctx, "course.create", "course", c.id, { price: v.price, mode: v.mode });
    done(c.id);
    return "Draft saved. Add lessons, then publish it.";
  });
}

export async function addLesson(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await courseCtx();
    const c = await myCourse(ctx, z.uuid().parse(fd.get("courseId")));
    if (c.status === "closed") throw new UserError("This course is closed.");
    const title = await moderate(ctx, "course", z.string().trim().min(2, "Give the lesson a title").max(120).parse(fd.get("title")));
    const body = await moderate(ctx, "course", readField(fd, "body", text(LESSON_MAX)).trim());
    if (body.length < 20) throw new UserError("Write the lesson itself (at least 20 characters).");
    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"course:" + c.id}))`);
      const [{ m }] = await tx.select({ m: max(s.courseLessons.position) }).from(s.courseLessons).where(eq(s.courseLessons.courseId, c.id));
      if ((m ?? -1) + 1 >= MAX_LESSONS) throw new UserError(`A course has at most ${MAX_LESSONS} lessons.`);
      await tx.insert(s.courseLessons).values({ courseId: c.id, position: (m ?? -1) + 1, title, body });
    });
    await audit(ctx, "course.lesson", "course", c.id);
    done(c.id);
    return "Lesson added.";
  });
}

/** The creator publishes or closes a course; a market manager can close one. Closing keeps lessons open for people who joined. */
export async function setCourseStatus(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await courseCtx();
    const status = z.enum(["live", "closed"]).parse(fd.get("status"));
    const c = await myCourse(ctx, z.uuid().parse(fd.get("courseId")), status === "closed");
    if (status === "live") {
      if (c.status !== "draft") throw new UserError("Only a draft can be published.");
      const [{ n }] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(s.courseLessons).where(eq(s.courseLessons.courseId, c.id));
      if (!n) throw new UserError("Add at least one lesson first.");
      if (c.mode === "cohort" && c.cohortStart && c.cohortStart < new Date()) throw new UserError("The cohort start date has passed. Make a new course with a later date.");
    }
    await db.update(s.courses).set({ status }).where(eq(s.courses.id, c.id));
    await audit(ctx, status === "live" ? "course.publish" : "course.close", "course", c.id);
    done(c.id);
    return status === "live" ? "Published. People can join now." : "Closed to new learners. People who joined keep their lessons.";
  });
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
async function pay(tx: Tx, payerWallet: string, creatorId: string, schoolId: string, amount: number, memo: string, by: string) {
  if (amount <= 0) return 0;
  const fee = feeOf(amount);
  const seller = await ensureWallet(creatorId, schoolId, tx);
  await post(tx, [
    { account: "wallet", walletId: payerWallet, amount: -amount, category: "purchase" },
    { account: "wallet", walletId: seller.id, amount: amount - fee, category: "purchase" },
    { account: "platform_fees", amount: fee, category: "fee" },
  ], { memo, by, role: "learner" });
  return fee;
}

/** Join a course: for yourself, or a parent for their child. Paid courses are paid at once from the payer's wallet, with no refunds. */
export async function joinCourse(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await courseCtx();
    const courseId = z.uuid().parse(fd.get("courseId"));
    const forUser = (fd.get("forUserId") as string | null) || ctx.user.id;
    let learnerAge = ageOfStudent(await studentOf(ctx.user.id, ctx.school.id));
    if (forUser !== ctx.user.id) {
      const kid = (await myStudents(ctx.school.id, ctx.user.id)).find((k) => k.userId === forUser && k.userId !== ctx.user.id);
      if (!kid) throw new Forbidden("You can join a course for yourself or your own child.");
      learnerAge = ageOfStudent(kid);
    }
    const r = await db.transaction(async (tx) => {
      const [c] = await tx.select().from(s.courses).where(and(eq(s.courses.id, courseId), eq(s.courses.schoolId, ctx.school.id))).for("update");
      if (!c) throw new UserError("Course not found");
      if (c.creatorId === forUser) throw new UserError("You can't join your own course.");
      if (!ratingAllows(c.ageRating, learnerAge)) throw new UserError("This course isn't for this age group.");
      const [{ n }] = await tx.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(s.courseLessons).where(eq(s.courseLessons.courseId, c.id));
      const had = await tx.query.courseEnrolments.findFirst({ where: and(eq(s.courseEnrolments.courseId, c.id), eq(s.courseEnrolments.userId, forUser)) });
      const why = joinRefusal({ status: c.status, mode: c.mode, cohortStart: c.cohortStart, lessons: n }, !!had);
      if (why) throw new UserError(why);
      const price = Number(c.price);
      let fee = 0;
      if (price > 0) {
        const wallet = await ensureWallet(ctx.user.id, ctx.school.id, tx);
        const w = await lockWallet(tx, wallet.id);
        const selfMinor = forUser === ctx.user.id && learnerAge != null && learnerAge < 13;
        if (selfMinor) throw new UserError("Ask your parent to join this course for you.");
        const check = spendCheck({ balance: await balanceOf(w.id, tx), frozen: w.frozen, dailyLimit: w.dailyLimit, approveAbove: w.approveAbove, spentToday: await spentToday(w.id, tx) }, price);
        if (check === "approval") throw new UserError("This is above the amount your parent lets you spend alone. Ask them to join the course for you.");
        if (check !== "ok") throw new UserError(check);
        fee = await pay(tx, w.id, c.creatorId, ctx.school.id, price, `Course: ${c.title}`.slice(0, 200), ctx.user.id);
      }
      await tx.insert(s.courseEnrolments).values({ courseId: c.id, userId: forUser, paidBy: ctx.user.id, amount: price, fee });
      return { c, price };
    });
    await audit(ctx, "course.join", "course", courseId, { forUser, amount: r.price });
    done(courseId);
    return `${r.price ? `Paid ${formatUGX(r.price, ctx.school.currency)}. ` : ""}${forUser === ctx.user.id ? "You've" : "Your child has"} joined. ${r.c.mode === "self_paced" ? "Every lesson is open." : "Lessons open on the dates shown."}`;
  });
}

/** A market manager joins a whole class to a course, paying for every learner not already in it from their own wallet. */
export async function enrolClass(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("market.manage");
    await assertFeature(ctx.school.id, "marketplace");
    const courseId = z.uuid().parse(fd.get("courseId")), streamId = z.uuid().parse(fd.get("streamId"));
    const year = await db.query.academicYears.findFirst({ where: and(eq(s.academicYears.schoolId, ctx.school.id), eq(s.academicYears.isActive, true)) });
    if (!year) throw new UserError("Set the current academic year first.");
    const learners = (await db.select({ userId: s.students.userId, dob: s.students.dateOfBirth }).from(s.enrolments).innerJoin(s.students, eq(s.students.id, s.enrolments.studentId))
      .where(and(eq(s.enrolments.schoolId, ctx.school.id), eq(s.enrolments.streamId, streamId), eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active")))).filter((x): x is { userId: string; dob: string } => !!x.userId);
    if (!learners.length) throw new UserError("No learners with an EDUCOM sign-in in that class.");
    const r = await db.transaction(async (tx) => {
      const [c] = await tx.select().from(s.courses).where(and(eq(s.courses.id, courseId), eq(s.courses.schoolId, ctx.school.id))).for("update");
      if (!c) throw new UserError("Course not found");
      const [{ n }] = await tx.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(s.courseLessons).where(eq(s.courseLessons.courseId, c.id));
      const why = joinRefusal({ status: c.status, mode: c.mode, cohortStart: c.cohortStart, lessons: n }, false);
      if (why) throw new UserError(why);
      const had = new Set((await tx.select({ u: s.courseEnrolments.userId }).from(s.courseEnrolments).where(and(eq(s.courseEnrolments.courseId, c.id), inArray(s.courseEnrolments.userId, learners.map((l) => l.userId))))).map((x) => x.u));
      const fresh = learners.filter((l) => !had.has(l.userId) && l.userId !== c.creatorId && ratingAllows(c.ageRating, ageOfStudent({ dateOfBirth: l.dob })));
      if (!fresh.length) throw new UserError("Everyone in that class who can take it has already joined.");
      const price = Number(c.price), total = price * fresh.length;
      let fee = 0;
      if (total > 0) {
        const wallet = await ensureWallet(ctx.user.id, ctx.school.id, tx);
        const w = await lockWallet(tx, wallet.id);
        if (w.frozen) throw new UserError("Your wallet is frozen.");
        if ((await balanceOf(w.id, tx)) < total) throw new UserError(`This needs ${formatUGX(total, ctx.school.currency)} in your wallet for ${fresh.length} learners.`);
        const seen = Number(fd.get("expect"));
        if (Number.isFinite(seen) && seen > 0 && seen !== total) throw new UserError(`The total is now ${formatUGX(total, ctx.school.currency)} for ${fresh.length} learners. Check it and press again.`);
        fee = await pay(tx, w.id, c.creatorId, ctx.school.id, total, `Course for a class: ${c.title}`.slice(0, 200), ctx.user.id);
      }
      const each = fresh.length ? Math.floor(fee / fresh.length) : 0;
      await tx.insert(s.courseEnrolments).values(fresh.map((l) => ({ courseId: c.id, userId: l.userId, paidBy: ctx.user.id, amount: price, fee: each })));
      return { joined: fresh.length, total };
    });
    await audit(ctx, "course.enrol_class", "course", courseId, { streamId, joined: r.joined, total: r.total });
    done(courseId);
    return `${r.joined} learners joined${r.total ? ` for ${formatUGX(r.total, ctx.school.currency)}` : ""}.`;
  });
}

/** The learner ticks a lesson as done, or unticks it (C-EDU-114). */
export async function tickLesson(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await courseCtx();
    const v = z.object({ courseId: z.uuid(), lessonId: z.uuid(), done: z.enum(["1", "0"]) }).parse(Object.fromEntries(fd));
    const r = await markLesson(ctx, v.courseId, v.lessonId, v.done === "1");
    done(v.courseId);
    return r.finished ? "You've finished the course. Your certificate is ready." : v.done === "1" ? "Marked as done." : "Marked as not done.";
  });
}
