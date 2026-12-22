import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { Forbidden, refuseInSupportSession, type Ctx } from "./auth";
import { audit } from "./audit";
import { UserError } from "./errors";
import { activeYear, roster, streamLabel, todayUG, visibleStreamIds } from "./queries";
import { schoolDay } from "./timetable";
import { studentOf } from "./wallet";
import { recordAttendance } from "./attendance-service";
import { checkinStatus, codeFor, codeValid, locationVerdict, parseCode, REFUSAL, sessionProblem, WINDOW_S, type Fix } from "./qr-attendance-rules";

const base = () => (process.env.BETTER_AUTH_URL || "https://educom.alfinega.com").replace(/\/$/, "");

async function assertTeachesStream(ctx: Ctx, streamId: string) {
  if (!ctx.perms.has("attendance.mark")) throw new Forbidden("You can't take attendance.");
  const stream = await db.query.streams.findFirst({ where: and(eq(s.streams.id, streamId), eq(s.streams.schoolId, ctx.school.id)) });
  if (!stream) throw new UserError("That class isn't in this school.");
  const visible = await visibleStreamIds(ctx);
  if (visible && !visible.includes(streamId)) throw new Forbidden("You can only take attendance for classes you teach.");
  return stream;
}

/** Opens a QR register for one class today. Any register still open for that class is closed first. */
export async function openSession(ctx: Ctx, v: { streamId: string; minutes: number; lateAfter: number; radiusM: number | null; lat: number | null; lng: number | null }) {
  if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
  await assertTeachesStream(ctx, v.streamId);
  const problem = sessionProblem(v);
  if (problem) throw new UserError(problem);
  const today = todayUG();
  if (!schoolDay(today)) throw new UserError("Registers can only be taken on school days.");
  const year = await activeYear(ctx.school.id);
  if (!year || today < year.startsOn || today > year.endsOn) throw new UserError("Today is outside the active academic year.");
  const now = Date.now();
  const id = await db.transaction(async (tx) => {
    await tx.update(s.attendanceSessions).set({ closedAt: new Date(now) })
      .where(and(eq(s.attendanceSessions.streamId, v.streamId), eq(s.attendanceSessions.date, today), isNull(s.attendanceSessions.closedAt)));
    const [row] = await tx.insert(s.attendanceSessions).values({
      schoolId: ctx.school.id, streamId: v.streamId, date: today, openedBy: ctx.user.id,
      closesAt: new Date(now + v.minutes * 60_000), lateAfter: new Date(now + v.lateAfter * 60_000),
      secret: randomBytes(32).toString("hex"),
      lat: v.radiusM === null ? null : v.lat, lng: v.radiusM === null ? null : v.lng, radiusM: v.radiusM,
    }).returning({ id: s.attendanceSessions.id });
    return row.id;
  });
  await audit(ctx, "attendance.qr_open", "stream", v.streamId, { session: id, minutes: v.minutes, locationCheck: v.radiusM !== null, radiusM: v.radiusM });
  return id;
}

async function teacherSession(ctx: Ctx, id: string) {
  const sess = await db.query.attendanceSessions.findFirst({ where: and(eq(s.attendanceSessions.id, id), eq(s.attendanceSessions.schoolId, ctx.school.id)) });
  if (!sess) throw new UserError("That register wasn't found.");
  await assertTeachesStream(ctx, sess.streamId);
  return sess;
}

/** A class's name, whatever stage it is at. */
export async function className(streamId: string) {
  const [r] = await db.select({ name: s.streams.name, level: s.levels.name }).from(s.streams).innerJoin(s.levels, eq(s.levels.id, s.streams.levelId)).where(eq(s.streams.id, streamId));
  return r ? streamLabel(r) : "your class";
}

const isOpen = (x: { closedAt: Date | null; closesAt: Date; date: string }, now = Date.now()) => !x.closedAt && x.closesAt.getTime() > now && x.date === todayUG();

/** What the teacher's screen shows: the current code and who has checked in. */
export async function sessionFrame(ctx: Ctx, id: string) {
  const sess = await teacherSession(ctx, id);
  const now = Date.now();
  const open = isOpen(sess, now);
  const year = await activeYear(ctx.school.id);
  const [kids, checks] = await Promise.all([
    year ? roster(sess.streamId, year.id) : Promise.resolve([]),
    db.select().from(s.attendanceCheckins).where(eq(s.attendanceCheckins.sessionId, sess.id)),
  ]);
  const name = new Map(kids.map((k) => [k.id, `${k.firstName} ${k.lastName}`]));
  let svg: string | null = null, url: string | null = null;
  if (open) {
    url = `${base()}/attend/${codeFor(sess.id, sess.secret, now)}`;
    const QRCode = (await import("qrcode")).default;
    svg = await QRCode.toString(url, { type: "svg", margin: 1, width: 320, errorCorrectionLevel: "M" });
  }
  const nextChangeMs = WINDOW_S * 1000 - (now % (WINDOW_S * 1000));
  return {
    streamId: sess.streamId, className: await className(sess.streamId), open, svg, url, nextChangeMs, closesAt: sess.closesAt.toISOString(), lateAfter: sess.lateAfter.toISOString(),
    locationCheck: sess.radiusM !== null, radiusM: sess.radiusM, total: kids.length,
    checkins: checks.filter((c) => name.has(c.studentId)).sort((a, b) => a.at.getTime() - b.at.getTime())
      .map((c) => ({ name: name.get(c.studentId)!, status: c.status, distanceM: c.distanceM, at: c.at.toISOString() })),
  };
}

/** Ends a register. With markRestAbsent, everyone who neither scanned nor was already marked today is marked absent (parent alerts follow the school's settings). */
export async function closeSession(ctx: Ctx, id: string, markRestAbsent: boolean) {
  if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
  const sess = await teacherSession(ctx, id);
  if (!sess.closedAt) await db.update(s.attendanceSessions).set({ closedAt: new Date() }).where(eq(s.attendanceSessions.id, sess.id));
  let note = "Register closed.";
  if (markRestAbsent) {
    if (sess.date !== todayUG()) throw new UserError("Only today's register can mark the rest absent. Use the register screen for other days.");
    const year = await activeYear(ctx.school.id);
    const kids = year ? await roster(sess.streamId, year.id) : [];
    const marked = new Set((await db.select({ id: s.attendance.studentId }).from(s.attendance)
      .where(and(eq(s.attendance.date, sess.date), inArray(s.attendance.studentId, kids.map((k) => k.id).concat("00000000-0000-0000-0000-000000000000"))))).map((r) => r.id));
    const rest = kids.filter((k) => !marked.has(k.id));
    if (rest.length) {
      const { count, alertNote } = await recordAttendance(ctx, { streamId: sess.streamId, date: sess.date, rows: rest.map((k) => ({ studentId: k.id, status: "absent" as const, note: "Didn't check in by QR" })) });
      note = `Register closed. ${count} marked absent.${alertNote}`;
    } else note = "Register closed. Everyone was already marked.";
  }
  await audit(ctx, "attendance.qr_close", "stream", sess.streamId, { session: sess.id, markRestAbsent });
  return note;
}

/** What a student sees before checking in: which class, and whether their location is needed. */
export async function describeCode(ctx: Ctx, code: string) {
  const p = parseCode(code);
  if (!p) return null;
  const sess = await db.query.attendanceSessions.findFirst({ where: and(eq(s.attendanceSessions.id, p.id), eq(s.attendanceSessions.schoolId, ctx.school.id)) });
  if (!sess) return null;
  return { open: isOpen(sess), locationCheck: sess.radiusM !== null, className: await className(sess.streamId) };
}

/** A student's scan. Marks them present or late, or refuses when they are too far away (and records the attempt for the teacher). */
export async function checkIn(ctx: Ctx, code: string, fix: Fix | null) {
  refuseInSupportSession(ctx);
  if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
  const student = await studentOf(ctx.user.id, ctx.school.id);
  if (!student) throw new UserError("Only students check in with this code. Sign in with your own student account.");
  const p = parseCode(code);
  const sess = p ? await db.query.attendanceSessions.findFirst({ where: and(eq(s.attendanceSessions.id, p.id), eq(s.attendanceSessions.schoolId, ctx.school.id)) }) : null;
  if (!p || !sess) throw new UserError("That code isn't an EDUCOM register for your school.");
  const now = Date.now();
  if (!isOpen(sess, now)) throw new UserError("This register has closed. Ask your teacher.");
  if (!codeValid(sess.secret, p, now)) throw new UserError("That code has changed. Scan the code on your teacher's screen again.");
  const year = await activeYear(ctx.school.id);
  if (!year || !(await roster(sess.streamId, year.id)).some((k) => k.id === student.id)) throw new UserError("You aren't in the class this register is for.");
  const prev = await db.query.attendanceCheckins.findFirst({ where: and(eq(s.attendanceCheckins.sessionId, sess.id), eq(s.attendanceCheckins.studentId, student.id)) });
  if (prev && prev.status !== "outside") return prev.status === "late" ? "You're already checked in (late)." : "You're already checked in.";
  const center = sess.radiusM !== null && sess.lat !== null && sess.lng !== null ? { lat: sess.lat, lng: sess.lng, radiusM: sess.radiusM } : null;
  const verdict = locationVerdict(center, fix);
  const accuracy = fix && Number.isFinite(fix.accuracy) ? Math.min(Math.round(fix.accuracy), 100000) : null;
  if (!verdict.ok) {
    if (verdict.reason === "outside") {
      await db.insert(s.attendanceCheckins).values({ sessionId: sess.id, studentId: student.id, status: "outside", distanceM: verdict.distance, accuracyM: accuracy })
        .onConflictDoUpdate({ target: [s.attendanceCheckins.sessionId, s.attendanceCheckins.studentId], set: { distanceM: verdict.distance, accuracyM: accuracy, at: new Date() } });
    }
    throw new UserError(REFUSAL[verdict.reason]);
  }
  const status = checkinStatus(now, sess.lateAfter.getTime());
  await db.transaction(async (tx) => {
    await tx.insert(s.attendanceCheckins).values({ sessionId: sess.id, studentId: student.id, status, distanceM: verdict.distance, accuracyM: center ? accuracy : null })
      .onConflictDoUpdate({ target: [s.attendanceCheckins.sessionId, s.attendanceCheckins.studentId], set: { status, distanceM: verdict.distance, accuracyM: center ? accuracy : null, at: new Date() } });
    await tx.insert(s.attendance).values({ schoolId: ctx.school.id, streamId: sess.streamId, studentId: student.id, date: sess.date, status, note: "QR check-in", markedBy: sess.openedBy })
      .onConflictDoUpdate({ target: [s.attendance.studentId, s.attendance.date], set: { status, note: "QR check-in", markedBy: sess.openedBy, updatedAt: new Date(), streamId: sess.streamId } });
  });
  await audit(ctx, "attendance.qr_checkin", "student", student.id, { session: sess.id, status, distanceM: verdict.distance });
  return status === "late" ? "Checked in, marked late." : "Checked in. You're marked present.";
}

/** Today's open registers for classes this teacher may mark (to come back to the screen). */
export async function openSessionsFor(ctx: Ctx) {
  const rows = await db.select().from(s.attendanceSessions)
    .where(and(eq(s.attendanceSessions.schoolId, ctx.school.id), eq(s.attendanceSessions.date, todayUG()), isNull(s.attendanceSessions.closedAt)));
  const visible = await visibleStreamIds(ctx);
  return rows.filter((r) => isOpen(r) && (!visible || visible.includes(r.streamId)));
}
