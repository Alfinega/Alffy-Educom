import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { Forbidden, type Ctx } from "./auth";
import { audit } from "./audit";
import { UserError } from "./errors";
import { activeYear } from "./queries";
import { assertFeature } from "./safety";
import { schoolDay } from "./timetable";
import { PUNCH_BATCH_MAX, TOKEN_PREFIX, arrivalStatus, deviceRefusal, kampala, normCode, readPunch, type DeviceAudience, type Outcome, type RawPunch } from "./device-rules";

/* Attendance from biometric devices (C-EDU-092). Nothing happens until a school admin adds a device, which gives a token
   to put into the device or its connector. The device sends who and when; the first arrival of a school day marks the
   student or staff member present or late, and never changes a mark a person already made. */

const hash = (t: string) => createHash("sha256").update(t).digest("base64url");
const assertAdmin = (ctx: Ctx) => { if (!ctx.perms.has("settings.manage")) throw new Forbidden("Only school admins manage attendance devices."); };

export async function listDevices(ctx: Ctx) {
  assertAdmin(ctx);
  const rows = await db.select({ id: s.attendanceDevices.id, name: s.attendanceDevices.name, location: s.attendanceDevices.location, audience: s.attendanceDevices.audience, lateAfter: s.attendanceDevices.lateAfter, tokenHint: s.attendanceDevices.tokenHint, active: s.attendanceDevices.active, lastSeenAt: s.attendanceDevices.lastSeenAt, createdAt: s.attendanceDevices.createdAt })
    .from(s.attendanceDevices).where(eq(s.attendanceDevices.schoolId, ctx.school.id)).orderBy(s.attendanceDevices.name);
  return rows.map((r) => ({ ...r, audience: r.audience as DeviceAudience }));
}

type DeviceInput = { name: string; location?: string; audience: string; lateAfter: string };
/** Adds a device. The token is shown once; EDUCOM keeps only its hash. */
export async function addDevice(ctx: Ctx, v: DeviceInput) {
  assertAdmin(ctx);
  const bad = deviceRefusal(v);
  if (bad) throw new UserError(bad);
  const token = TOKEN_PREFIX + randomBytes(24).toString("base64url");
  const [row] = await db.insert(s.attendanceDevices).values({ schoolId: ctx.school.id, name: v.name.trim(), location: (v.location ?? "").trim().slice(0, 120), audience: v.audience, lateAfter: v.lateAfter, tokenHash: hash(token), tokenHint: token.slice(-4), createdBy: ctx.user.id }).returning({ id: s.attendanceDevices.id });
  await audit(ctx, "device.add", "attendance_device", row.id, { name: v.name.trim(), audience: v.audience });
  return { id: row.id, token };
}

async function ownDevice(ctx: Ctx, id: string) {
  const d = await db.query.attendanceDevices.findFirst({ where: and(eq(s.attendanceDevices.id, id), eq(s.attendanceDevices.schoolId, ctx.school.id)) });
  if (!d) throw new UserError("Device not found.");
  return d;
}

export async function updateDevice(ctx: Ctx, id: string, v: DeviceInput & { active: boolean }) {
  assertAdmin(ctx);
  await ownDevice(ctx, id);
  const bad = deviceRefusal(v);
  if (bad) throw new UserError(bad);
  await db.update(s.attendanceDevices).set({ name: v.name.trim(), location: (v.location ?? "").trim().slice(0, 120), audience: v.audience, lateAfter: v.lateAfter, active: v.active }).where(eq(s.attendanceDevices.id, id));
  await audit(ctx, "device.update", "attendance_device", id, { active: v.active, audience: v.audience, lateAfter: v.lateAfter });
}

export async function newDeviceToken(ctx: Ctx, id: string) {
  assertAdmin(ctx);
  await ownDevice(ctx, id);
  const token = TOKEN_PREFIX + randomBytes(24).toString("base64url");
  await db.update(s.attendanceDevices).set({ tokenHash: hash(token), tokenHint: token.slice(-4) }).where(eq(s.attendanceDevices.id, id));
  await audit(ctx, "device.token", "attendance_device", id, {});
  return token;
}

export async function removeDevice(ctx: Ctx, id: string) {
  assertAdmin(ctx);
  const d = await ownDevice(ctx, id);
  await db.delete(s.attendanceDevices).where(eq(s.attendanceDevices.id, id));
  await audit(ctx, "device.remove", "attendance_device", id, { name: d.name });
}

export async function recentPunches(ctx: Ctx, opts: { deviceId?: string | null; limit?: number } = {}) {
  assertAdmin(ctx);
  const rows = await db.select({ id: s.devicePunches.id, deviceId: s.devicePunches.deviceId, device: s.attendanceDevices.name, code: s.devicePunches.code, at: s.devicePunches.at, direction: s.devicePunches.direction, outcome: s.devicePunches.outcome, studentId: s.devicePunches.studentId, membershipId: s.devicePunches.membershipId,
      student: sql<string | null>`(select first_name || ' ' || last_name from students where id = ${s.devicePunches.studentId})`, staff: sql<string | null>`(select u.name from memberships m join users u on u.id = m.user_id where m.id = ${s.devicePunches.membershipId})` })
    .from(s.devicePunches).innerJoin(s.attendanceDevices, eq(s.attendanceDevices.id, s.devicePunches.deviceId))
    .where(and(eq(s.devicePunches.schoolId, ctx.school.id), opts.deviceId ? eq(s.devicePunches.deviceId, opts.deviceId) : undefined))
    .orderBy(desc(s.devicePunches.at)).limit(Math.min(500, opts.limit ?? 100));
  return rows.map((r) => ({ ...r, outcome: r.outcome as Outcome, person: r.student ?? r.staff ?? null }));
}

/** Called by a device or its connector with the device's token. Each punch is recorded once (same device, code and time). */
export async function receivePunches(token: string, punches: RawPunch[]) {
  if (!token.startsWith(TOKEN_PREFIX)) return { status: 401 as const, error: "unknown device" };
  const dev = await db.query.attendanceDevices.findFirst({ where: eq(s.attendanceDevices.tokenHash, hash(token)) });
  if (!dev || !dev.active) return { status: 401 as const, error: dev ? "device switched off" : "unknown device" };
  if (!Array.isArray(punches) || punches.length === 0) return { status: 400 as const, error: "send punches: [{ code, at, direction }]" };
  if (punches.length > PUNCH_BATCH_MAX) return { status: 400 as const, error: `send at most ${PUNCH_BATCH_MAX} punches at a time` };
  try { await assertFeature(dev.schoolId, "devices"); } catch (e) { return { status: 503 as const, error: (e as Error).message }; }
  await db.update(s.attendanceDevices).set({ lastSeenAt: new Date() }).where(eq(s.attendanceDevices.id, dev.id));

  const now = new Date();
  const read = punches.map((p) => readPunch(p ?? {}, now));
  const codes = [...new Set(read.flatMap((r) => (r.ok ? [r.code] : [])))];
  const year = await activeYear(dev.schoolId);
  const wantStudents = dev.audience !== "staff", wantStaff = dev.audience !== "students";
  // Match codes: students by admission or student number, staff by staff number.
  const kids = codes.length ? await db.select({ id: s.students.id, adm: s.students.admissionNo, no: s.students.studentNo }).from(s.students)
    .where(and(eq(s.students.schoolId, dev.schoolId), sql`(upper(replace(${s.students.admissionNo}, ' ', '')) in ${codes} or upper(replace(coalesce(${s.students.studentNo}, ''), ' ', '')) in ${codes})`)) : [];
  const staff = codes.length ? await db.select({ id: s.staffProfiles.membershipId, no: s.staffProfiles.staffNo }).from(s.staffProfiles)
    .where(and(eq(s.staffProfiles.schoolId, dev.schoolId), sql`upper(replace(${s.staffProfiles.staffNo}, ' ', '')) in ${codes}`)) : [];
  const kidOf = new Map<string, string>(), staffOf = new Map<string, string>();
  for (const k of kids) { kidOf.set(normCode(k.adm), k.id); if (k.no) kidOf.set(normCode(k.no), k.id); }
  for (const m of staff) if (m.no) staffOf.set(normCode(m.no), m.id);
  const streamOf = new Map(year && kids.length ? (await db.select({ st: s.enrolments.studentId, stream: s.enrolments.streamId }).from(s.enrolments)
    .where(and(eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active"), inArray(s.enrolments.studentId, kids.map((k) => k.id))))).map((e) => [e.st, e.stream]) : []);

  const results: { index: number; outcome: Outcome | "invalid"; error?: string }[] = [];
  let marked = 0;
  for (const [i, r] of read.entries()) {
    if (!r.ok) { results.push({ index: i, outcome: r.outcome, error: r.error }); continue; }
    const kid = kidOf.get(r.code), member = staffOf.get(r.code);
    const { date, time } = kampala(r.at);
    let outcome: Outcome;
    if (!kid && !member) outcome = "unknown_person";
    else if ((kid && !wantStudents && !member) || (member && !wantStaff && !kid)) outcome = "wrong_audience";
    else if (!schoolDay(date)) outcome = "not_school_day";
    else if (r.direction === "out") outcome = "out_punch";
    else if (kid && wantStudents) {
      const stream = streamOf.get(kid);
      if (!year || date < year.startsOn || date > year.endsOn) outcome = "outside_year";
      else if (!stream) outcome = "not_enrolled";
      else {
        const status = arrivalStatus(time, dev.lateAfter);
        const ins = await db.insert(s.attendance).values({ schoolId: dev.schoolId, streamId: stream, studentId: kid, date, status, note: `Device: ${dev.name} at ${time}` }).onConflictDoNothing().returning({ id: s.attendance.id });
        outcome = ins.length ? status : "already_marked";
      }
    } else {
      const status = arrivalStatus(time, dev.lateAfter);
      const ins = await db.insert(s.staffAttendance).values({ schoolId: dev.schoolId, membershipId: member!, date, status }).onConflictDoNothing().returning({ id: s.staffAttendance.id });
      outcome = ins.length ? status : "already_marked";
    }
    const saved = await db.insert(s.devicePunches).values({ deviceId: dev.id, schoolId: dev.schoolId, code: r.code, at: r.at, direction: r.direction, studentId: kid ?? null, membershipId: member ?? null, outcome }).onConflictDoNothing().returning({ id: s.devicePunches.id });
    if (!saved.length) outcome = "duplicate";
    if (outcome === "present" || outcome === "late") marked++;
    results.push({ index: i, outcome });
  }
  return { status: 200 as const, device: dev.name, received: punches.length, marked, results };
}
