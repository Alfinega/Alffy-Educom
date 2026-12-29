import "server-only";
import { and, asc, desc, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { audit } from "./audit";
import { Forbidden, type Ctx } from "./auth";
import { UserError } from "./errors";
import { findClass, seatFor, type OnlineClass } from "./online-classes";
import { activeSwitches } from "./safety";
import {
  GRACE_MS, KEEP_DAYS, looksLikeVideo, PART_MAX, platformSwitch, QUIET_MS, recordingNow, recordingSetting, RECORDING_MAX_BYTES, RECORDING_MAX_MS,
} from "./recording-rules";
import { deleteParts, putPart } from "./recording-store";

/**
 * Recording online classes (C-EDU-125): BUILT AND SWITCHED OFF. Three switches must all be on before anything can be
 * recorded, stored, listed or watched, and before a Record button is drawn:
 *  1. EDUCOM's: LESSON_RECORDING=on, with a private storage bucket of its own (recording-rules.ts platformSwitch);
 *  2. the school's: Settings > Recorded lessons, where an admin confirms that parents and teachers have been told;
 *  3. the safety switch for online classes, which stops recording along with everything else in them.
 * Only the teacher who presses Record is recorded: their own camera, shared screen, whiteboard and microphone. The
 * page never adds anyone else's picture or sound (recorder.ts), and everyone in the lesson is told while it runs.
 */
const R = s.lessonRecordings, Parts = s.lessonRecordingParts;
type Row = typeof R.$inferSelect;

/** Has EDUCOM switched recording on for the platform? Decides whether schools even see the setting. */
export const recordingOffered = () => platformSwitch(process.env).on;

export async function recordingOn(school: { id: string; settings: Ctx["school"]["settings"] }) {
  if (!recordingOffered() || !recordingSetting(school.settings.recording).on) return false;
  return !(await activeSwitches(school.id)).some((k) => k.feature === "online_classes" || k.feature === "*");
}
async function assertOn(ctx: Ctx) {
  if (!(await recordingOn(ctx.school))) throw new UserError("Lesson recording isn't switched on.");
}

async function hostSeat(ctx: Ctx, classId: string) {
  if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
  const c = await findClass(ctx, classId);
  if (!c) throw new UserError("Lesson not found");
  if ((await seatFor(ctx, c)).role !== "host") throw new Forbidden("Only the teacher can record the lesson.");
  return c;
}

/** Is this lesson being recorded right now? For the notice everyone in it sees. */
export async function beingRecorded(classId: string) {
  const r = await db.query.lessonRecordings.findFirst({ where: and(eq(R.classId, classId), isNull(R.endedAt), isNull(R.deletedAt), gt(R.lastPartAt, new Date(Date.now() - QUIET_MS))) });
  return !!r;
}

export async function startRecording(ctx: Ctx, classId: string, mime: Row["mime"]) {
  await assertOn(ctx);
  const c = await hostSeat(ctx, classId);
  if (c.status !== "live") throw new UserError("Start the lesson first.");
  if (c.audience === "staff") throw new UserError("Staff meetings can't be recorded.");
  if (c.breakouts) throw new UserError("Close the breakout rooms first. Groups are never recorded.");
  const P = s.onlineClassParticipants;
  const here = await db.query.onlineClassParticipants.findFirst({ where: and(eq(P.classId, c.id), eq(P.userId, ctx.user.id), isNull(P.leftAt)) });
  if (!here) throw new UserError("Join the lesson first.");
  const { keepDays } = recordingSetting(ctx.school.settings.recording);
  return db.transaction(async (tx) => {
    await tx.select({ id: s.onlineClasses.id }).from(s.onlineClasses).where(eq(s.onlineClasses.id, c.id)).for("update");
    const open = await tx.select().from(R).where(and(eq(R.classId, c.id), isNull(R.endedAt), isNull(R.deletedAt)));
    if (open.some((r) => recordingNow(r) && r.recordedBy !== ctx.user.id)) throw new UserError("Another teacher is already recording this lesson.");
    // One of the teacher's own that was cut off (the page closed) is finished here, and this is a new one.
    if (open.length) await tx.update(R).set({ endedAt: sql`${R.lastPartAt}` }).where(and(eq(R.classId, c.id), isNull(R.endedAt)));
    const [r] = await tx.insert(R).values({ schoolId: ctx.school.id, classId: c.id, recordedBy: ctx.user.id, mime, deleteAfter: new Date(Date.now() + keepDays * 86400_000) }).returning();
    await audit(ctx, "online_class.recording_start", "online_class", c.id, { recordingId: r.id, keepDays }, tx);
    return r;
  });
}

async function mine(ctx: Ctx, classId: string, id: string) {
  const r = await db.query.lessonRecordings.findFirst({ where: and(eq(R.id, id), eq(R.classId, classId), eq(R.schoolId, ctx.school.id)) });
  if (!r || r.recordedBy !== ctx.user.id) throw new UserError("Recording not found");
  return r;
}

/** Stores the next piece. Sending the same piece twice (a retry on a weak connection) is fine; skipping one isn't. */
export async function savePart(ctx: Ctx, classId: string, id: string, seq: number, body: Buffer) {
  await assertOn(ctx);
  const c = await hostSeat(ctx, classId);
  const r = await mine(ctx, classId, id);
  if (r.endedAt || r.deletedAt) throw new UserError("This recording has already stopped.");
  if (c.status !== "live" && !(c.status === "ended" && c.endedAt && Date.now() - c.endedAt.getTime() < GRACE_MS)) throw new UserError("This lesson has ended.");
  if (!body.length || body.length > PART_MAX) throw new UserError("That piece of the recording is empty or too big.");
  const [sum] = await db.select({ n: sql<number>`count(*)::int`, bytes: sql<number>`coalesce(sum(${Parts.bytes}), 0)::float8` }).from(Parts).where(eq(Parts.recordingId, r.id));
  if (seq < sum.n) return { next: sum.n };
  if (seq > sum.n) throw new UserError("A piece of the recording is missing.");
  if (seq === 0 && !looksLikeVideo(body, r.mime)) throw new UserError("That isn't a recording.");
  if (sum.bytes + body.length > RECORDING_MAX_BYTES || Date.now() - r.startedAt.getTime() > RECORDING_MAX_MS) throw new UserError("This recording is as long as one can be. Stop it and start another.");
  await putPart(r.id, seq, body, r.mime);
  await db.transaction(async (tx) => {
    await tx.insert(Parts).values({ recordingId: r.id, seq, bytes: body.length }).onConflictDoNothing();
    await tx.update(R).set({ lastPartAt: new Date() }).where(eq(R.id, r.id));
  });
  return { next: seq + 1 };
}

/** Stopping always works, even after recording has been switched off. */
export async function stopRecording(ctx: Ctx, classId: string, id: string) {
  const r = await mine(ctx, classId, id);
  if (r.endedAt) return;
  await db.update(R).set({ endedAt: new Date() }).where(and(eq(R.id, r.id), isNull(R.endedAt)));
  await audit(ctx, "online_class.recording_stop", "online_class", classId, { recordingId: r.id });
}

export type Recording = { id: string; classId: string; by: string; startedAt: Date; seconds: number; bytes: number; keepUntil: Date; status: "recording" | "ready" | "deleted"; mime: Row["mime"] };

/** A lesson's recordings, for the people it was for. Hosts also see the ones that were deleted. */
export async function recordingsOf(ctx: Ctx, c: OnlineClass): Promise<Recording[]> {
  const seat = await seatFor(ctx, c);
  // A parent's no to live classes (seat.why) doesn't stop a learner watching their own class's recording (C-EDU-133).
  if ((seat.role === "none" && !seat.why) || !(await recordingOn(ctx.school))) return [];
  const rows = await db.select({ r: R, by: s.users.name, bytes: sql<number>`(select coalesce(sum(p.bytes), 0)::float8 from lesson_recording_parts p where p.recording_id = ${R.id})` })
    .from(R).innerJoin(s.users, eq(s.users.id, R.recordedBy)).where(eq(R.classId, c.id)).orderBy(desc(R.startedAt));
  return rows.filter((x) => x.bytes > 0 && (seat.role === "host" || (!x.r.deletedAt && x.r.deleteAfter > new Date()))).map(({ r, by, bytes }) => ({
    id: r.id, classId: r.classId, by, startedAt: r.startedAt, bytes, keepUntil: r.deleteAfter, mime: r.mime,
    seconds: Math.max(1, Math.round(((r.endedAt ?? r.lastPartAt).getTime() - r.startedAt.getTime()) / 1000)),
    status: r.deletedAt || r.deleteAfter <= new Date() ? "deleted" as const : recordingNow(r) ? "recording" as const : "ready" as const,
  }));
}

/** One recording this person may watch, with its pieces; null for anyone else, and for everyone while recording is off. */
export async function watchable(ctx: Ctx, id: string) {
  if (!(await recordingOn(ctx.school))) return null;
  const r = await db.query.lessonRecordings.findFirst({ where: and(eq(R.id, id), eq(R.schoolId, ctx.school.id), isNull(R.deletedAt), gt(R.deleteAfter, new Date())) });
  const c = r && await findClass(ctx, r.classId);
  if (!r || !c) return null;
  const seat = await seatFor(ctx, c);
  if (seat.role === "none" && !seat.why) return null;
  const parts = await db.select({ seq: Parts.seq, bytes: Parts.bytes }).from(Parts).where(eq(Parts.recordingId, r.id)).orderBy(asc(Parts.seq));
  return parts.length ? { r, parts } : null;
}

/** Deletes a recording for good, before its last day. Its teacher, another host of the lesson, or a school admin. */
export async function deleteRecording(ctx: Ctx, id: string) {
  await assertOn(ctx);
  const r = await db.query.lessonRecordings.findFirst({ where: and(eq(R.id, id), eq(R.schoolId, ctx.school.id)) });
  if (!r) throw new UserError("Recording not found");
  const c = await hostSeat(ctx, r.classId);
  if (r.deletedAt) throw new UserError("That recording has already been deleted.");
  await erase(r.id, ctx.user.id);
  await audit(ctx, "online_class.recording_delete", "online_class", c.id, { recordingId: r.id });
  return c;
}

/** The files first, then the note that they're gone, so a failure half way is tried again and never hidden. */
async function erase(id: string, by: string | null) {
  // Closed first, so a piece still on its way can't land after the files have gone.
  await db.update(R).set({ endedAt: sql`coalesce(${R.endedAt}, ${R.lastPartAt})` }).where(eq(R.id, id));
  await deleteParts(id);
  await db.update(R).set({ deletedAt: new Date(), deletedBy: by }).where(eq(R.id, id));
}

/** The daily clear-out. It runs whenever there is storage, even with recording switched off again, so nothing outlives its last day. */
export async function sweepRecordings(now = new Date()) {
  await db.update(R).set({ endedAt: sql`${R.lastPartAt}` }).where(and(isNull(R.endedAt), lt(R.lastPartAt, new Date(now.getTime() - 3600_000))));
  const due = await db.select({ id: R.id }).from(R).where(and(isNull(R.deletedAt), lt(R.deleteAfter, now)));
  let failed = 0;
  for (const r of due) try { await erase(r.id, null); } catch (e) { failed++; console.error("recording not deleted", r.id, e); }
  if (failed) throw new Error(`${failed} of ${due.length} recordings past their last day could not be deleted`);
  return due.length;
}

/** The school's own switch. Switching it on needs the admin's word that parents and teachers have been told. */
export async function saveRecordingSetting(ctx: Ctx, v: { on: boolean; keepDays: number; told: boolean }) {
  if (!ctx.perms.has("settings.manage")) throw new Forbidden();
  if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
  if (!recordingOffered()) throw new UserError("Lesson recording isn't switched on.");
  if (!Number.isInteger(v.keepDays) || v.keepDays < KEEP_DAYS.min || v.keepDays > KEEP_DAYS.max) throw new UserError(`Keep recordings for ${KEEP_DAYS.min} to ${KEEP_DAYS.max} days.`);
  const before = ctx.school.settings.recording ?? null;
  if (v.on && !before?.on && !v.told) throw new UserError("Tick that parents and teachers have been told before you switch recording on.");
  const after = { ...(before ?? {}), on: v.on, keepDays: v.keepDays, ...(v.on && !before?.on ? { confirmedBy: ctx.user.id, confirmedAt: new Date().toISOString() } : {}) };
  await db.transaction(async (tx) => {
    await tx.update(s.schools).set({ settings: sql`jsonb_set(${s.schools.settings}, '{recording}', ${JSON.stringify(after)}::jsonb)` }).where(eq(s.schools.id, ctx.school.id));
    // Fewer days applies to what is already there too; more days never brings a promise forward.
    await tx.update(R).set({ deleteAfter: sql`least(${R.deleteAfter}, ${R.startedAt} + ${v.keepDays} * interval '1 day')` }).where(and(eq(R.schoolId, ctx.school.id), isNull(R.deletedAt)));
    await audit(ctx, "settings.recording", "school", ctx.school.id, { before, after }, tx);
  });
  return after;
}
