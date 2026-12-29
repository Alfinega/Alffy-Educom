import "server-only";
import { and, eq, inArray, isNull, lte, ne } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { audit } from "./audit";
import { UserError } from "./errors";
import { notify } from "./notifications";
import { ERASE_DAYS, ERASED_NAME, livePenalties, SCHOOL_PENALTY, TERMINATION_EXPORT_DAYS } from "./safety-net-rules";

/* Legal holds, erasure with a 30-day recovery window, and the school penalty ladder (C-EDU-055). */

type Actor = { user: { id: string }; school: { id: string } | null; impersonation?: { id: string; by: { id: string } } | null };

const schoolAdmins = async (schoolId: string) =>
  (await db.select({ id: s.memberships.userId }).from(s.memberships).where(and(eq(s.memberships.schoolId, schoolId), eq(s.memberships.role, "institution_admin")))).map((m) => m.id);

/* ---------- School penalty ladder ---------- */

export const schoolPenaltiesOf = (schoolId: string) => db.select().from(s.schoolPenalties).where(eq(s.schoolPenalties.schoolId, schoolId));

export async function applySchoolPenalty(actor: Actor, v: { schoolId: string; level: number; features: string[]; reason: string; days: number | null }) {
  if (!SCHOOL_PENALTY[v.level]) throw new UserError("Choose a level from 1 to 5.");
  if (v.level === 2 && !v.features.length) throw new UserError("Choose which features to restrict.");
  const expiresAt = v.days ? new Date(Date.now() + v.days * 86_400_000) : v.level === 5 ? new Date(Date.now() + TERMINATION_EXPORT_DAYS * 86_400_000) : null;
  const [p] = await db.insert(s.schoolPenalties).values({ schoolId: v.schoolId, level: v.level, features: v.level === 2 ? v.features : [], reason: v.reason, expiresAt, by: actor.user.id }).returning();
  // Suspended or terminated: everyone but the school's admins is signed out now; loginBlock keeps them out.
  if (v.level >= 4) {
    const members = await db.select({ id: s.memberships.userId, role: s.memberships.role }).from(s.memberships).where(eq(s.memberships.schoolId, v.schoolId));
    const out = [...new Set(members.filter((m) => m.role !== "institution_admin").map((m) => m.id))];
    if (out.length) await db.delete(s.sessions).where(and(inArray(s.sessions.userId, out), isNull(s.sessions.impersonatedBy)));
  }
  const text = v.level === 5 ? `${v.reason} You can sign in to export the school's data until ${expiresAt!.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}.` : v.reason;
  for (const id of await schoolAdmins(v.schoolId)) await notify(id, { kind: "security", title: `EDUCOM: ${SCHOOL_PENALTY[v.level]}`, body: text, href: "/dashboard" });
  await audit(actor, "school.penalty_applied", "school", v.schoolId, { penaltyId: p.id, level: v.level, features: p.features, reason: v.reason, days: v.days });
  return p;
}

export async function liftSchoolPenalty(actor: Actor, id: string) {
  const [p] = await db.update(s.schoolPenalties).set({ liftedAt: new Date(), liftedBy: actor.user.id }).where(and(eq(s.schoolPenalties.id, id), isNull(s.schoolPenalties.liftedAt))).returning();
  if (!p) throw new UserError("That penalty was already lifted.");
  for (const uid of await schoolAdmins(p.schoolId)) await notify(uid, { kind: "security", title: `EDUCOM lifted: ${SCHOOL_PENALTY[p.level]}`, body: p.reason, href: "/dashboard" });
  await audit(actor, "school.penalty_lifted", "school", p.schoolId, { penaltyId: p.id, level: p.level });
  return p;
}

/** True when a school penalty keeps this non-admin member from signing in (levels 4 and 5 in every school they belong to). */
export async function schoolPenaltyBlocksSignIn(userId: string): Promise<string | null> {
  const ms = await db.select({ schoolId: s.memberships.schoolId, role: s.memberships.role }).from(s.memberships).where(eq(s.memberships.userId, userId));
  if (!ms.length) return null;
  const pens = livePenalties(await db.select().from(s.schoolPenalties).where(inArray(s.schoolPenalties.schoolId, [...new Set(ms.map((m) => m.schoolId))])));
  const shut = (schoolId: string) => pens.some((p) => p.schoolId === schoolId && p.level >= 4);
  const open = ms.some((m) => m.role === "institution_admin" || !shut(m.schoolId));
  if (open) return null;
  return "Your school's EDUCOM account is suspended. Ask the school office.";
}

/* ---------- Legal holds ---------- */

/** The standing hold that covers this student (on them, their login or their school), if any. */
export async function holdFor(st: { id: string; userId: string | null; schoolId: string }) {
  const ids = [st.id, st.schoolId, ...(st.userId ? [st.userId] : [])];
  return db.query.legalHolds.findFirst({ where: and(inArray(s.legalHolds.targetId, ids), isNull(s.legalHolds.releasedAt)) });
}

export async function placeHold(actor: Actor, v: { scope: "student" | "user" | "school"; targetId: string; schoolId: string | null; reason: string; caseRef: string | null }) {
  const [h] = await db.insert(s.legalHolds).values({ ...v, placedBy: actor.user.id }).returning();
  await audit(actor, "legal_hold.placed", v.scope, v.targetId, { holdId: h.id, reason: v.reason, caseRef: v.caseRef });
  return h;
}

export async function releaseHold(actor: Actor, id: string) {
  const [h] = await db.update(s.legalHolds).set({ releasedAt: new Date(), releasedBy: actor.user.id }).where(and(eq(s.legalHolds.id, id), isNull(s.legalHolds.releasedAt))).returning();
  if (!h) throw new UserError("That hold was already released.");
  await audit(actor, "legal_hold.released", h.scope, h.targetId, { holdId: h.id });
  return h;
}

/* ---------- Erasure with a 30-day recovery window ---------- */

/** Hides the student at once (closed enrolments, no sign-in) and wipes their personal data after 30 days. */
export async function scheduleErasure(actor: Actor & { school: { id: string } }, v: { studentId: string; reason: string; requestId: string | null }) {
  const st = await db.query.students.findFirst({ where: and(eq(s.students.id, v.studentId), eq(s.students.schoolId, actor.school.id)) });
  if (!st) throw new UserError("Student not found.");
  if (st.deletedAt) throw new UserError("This student is already being erased.");
  const hold = await holdFor(st);
  if (hold) throw new UserError(`A legal hold stands on this record (${hold.caseRef ?? hold.reason}), so it can't be erased until the hold is released.`);
  return db.transaction(async (tx) => {
    const open = await tx.select({ id: s.enrolments.id }).from(s.enrolments).where(and(eq(s.enrolments.studentId, st.id), eq(s.enrolments.status, "active")));
    if (open.length) await tx.update(s.enrolments).set({ status: "withdrawn" }).where(inArray(s.enrolments.id, open.map((x) => x.id)));
    const now = new Date();
    await tx.update(s.students).set({ deletedAt: now, status: "withdrawn" }).where(eq(s.students.id, st.id));
    let userDeleted = false;
    if (st.userId) {
      const u = await tx.query.users.findFirst({ where: eq(s.users.id, st.userId) });
      if (u && !u.deletedAt) { await tx.update(s.users).set({ deletedAt: now }).where(eq(s.users.id, u.id)); userDeleted = true; }
      await tx.delete(s.sessions).where(eq(s.sessions.userId, st.userId));
    }
    const [e] = await tx.insert(s.erasures).values({ schoolId: st.schoolId, studentId: st.id, reason: v.reason, requestId: v.requestId, requestedBy: actor.user.id,
      eraseAfter: new Date(now.getTime() + ERASE_DAYS * 86_400_000), before: { status: st.status, enrolmentIds: open.map((x) => x.id), userDeleted } }).returning();
    await audit(actor, "students.erasure_scheduled", "student", st.id, { erasureId: e.id, reason: v.reason, requestId: v.requestId }, tx);
    return e;
  });
}

export async function requestRecovery(actor: Actor & { school: { id: string } }, id: string, reason: string) {
  const [e] = await db.update(s.erasures).set({ status: "recovery_requested", recoveryRequestedBy: actor.user.id, recoveryReason: reason })
    .where(and(eq(s.erasures.id, id), eq(s.erasures.schoolId, actor.school.id), eq(s.erasures.status, "scheduled"))).returning();
  if (!e) throw new UserError("This record can't be recovered now.");
  await audit(actor, "students.recovery_requested", "student", e.studentId, { erasureId: e.id, reason });
  return e;
}

/** The second person's approval puts the student back exactly as before. */
export async function approveRecovery(actor: Actor & { school: { id: string } }, id: string, problem: (e: typeof s.erasures.$inferSelect) => string | null) {
  return db.transaction(async (tx) => {
    const e = await tx.query.erasures.findFirst({ where: and(eq(s.erasures.id, id), eq(s.erasures.schoolId, actor.school.id)) });
    if (!e) throw new UserError("Not found.");
    const why = problem(e);
    if (why) throw new UserError(why);
    const st = await tx.query.students.findFirst({ where: eq(s.students.id, e.studentId) });
    if (!st) throw new UserError("Not found.");
    await tx.update(s.students).set({ deletedAt: null, status: e.before.status as typeof st.status }).where(eq(s.students.id, st.id));
    if (e.before.enrolmentIds.length) await tx.update(s.enrolments).set({ status: "active" }).where(inArray(s.enrolments.id, e.before.enrolmentIds));
    if (e.before.userDeleted && st.userId) await tx.update(s.users).set({ deletedAt: null }).where(eq(s.users.id, st.userId));
    await tx.update(s.erasures).set({ status: "recovered", recoveredBy: actor.user.id, doneAt: new Date() }).where(eq(s.erasures.id, e.id));
    await audit(actor, "students.recovered", "student", st.id, { erasureId: e.id, requestedBy: e.recoveryRequestedBy }, tx);
    return st;
  });
}

/** Withdraws a recovery request, leaving the erasure scheduled. */
export async function cancelRecovery(actor: Actor & { school: { id: string } }, id: string) {
  const [e] = await db.update(s.erasures).set({ status: "scheduled", recoveryRequestedBy: null, recoveryReason: null })
    .where(and(eq(s.erasures.id, id), eq(s.erasures.schoolId, actor.school.id), eq(s.erasures.status, "recovery_requested"))).returning();
  if (!e) throw new UserError("Nothing to cancel.");
  await audit(actor, "students.recovery_cancelled", "student", e.studentId, { erasureId: e.id });
}

/** Nightly: wipes the personal data of students whose 30 days have passed, unless a legal hold stands. Money and results stay, under "Erased student". */
export async function runErasures(now = new Date()) {
  const due = await db.select().from(s.erasures).where(and(inArray(s.erasures.status, ["scheduled", "held"]), lte(s.erasures.eraseAfter, now)));
  let erased = 0, held = 0;
  for (const e of due) {
    const st = await db.query.students.findFirst({ where: eq(s.students.id, e.studentId) });
    if (!st) continue;
    if (await holdFor(st)) { if (e.status !== "held") await db.update(s.erasures).set({ status: "held" }).where(eq(s.erasures.id, e.id)); held++; continue; }
    await db.transaction(async (tx) => {
      await tx.update(s.students).set({ ...ERASED_NAME, otherNames: null, dateOfBirth: "1900-01-01", nationalId: null, lin: null, unebIndexNo: null, photoUrl: null, phone: null, schoolEmail: null,
        house: null, previousSchool: null, transferReason: null, health: {}, academicHistory: {}, profile: {}, private: {}, consents: null, joinedOn: null, entryClass: null, userId: null }).where(eq(s.students.id, st.id));
      // The proof of consent keeps its answers and dates, without the parent's name.
      await tx.update(s.consentRecords).set({ givenBy: "Erased", relationship: null, recordedBy: null, recordedByName: "Erased" }).where(eq(s.consentRecords.studentId, st.id));
      // Guardians who belong to no other student and have no login of their own go too.
      const links = await tx.select({ g: s.studentGuardians.guardianId }).from(s.studentGuardians).where(eq(s.studentGuardians.studentId, st.id));
      await tx.delete(s.studentGuardians).where(eq(s.studentGuardians.studentId, st.id));
      for (const { g } of links) {
        const other = await tx.query.studentGuardians.findFirst({ where: eq(s.studentGuardians.guardianId, g) });
        const gd = await tx.query.guardians.findFirst({ where: eq(s.guardians.id, g) });
        if (!other && gd && !gd.userId) await tx.update(s.guardians).set({ name: "Erased", phone: "erased", email: null, occupation: null, relationship: "erased" }).where(eq(s.guardians.id, g));
      }
      // The student's login: emptied and closed. The row stays so old audit entries still point somewhere.
      if (st.userId) {
        await tx.delete(s.sessions).where(eq(s.sessions.userId, st.userId));
        await tx.delete(s.accounts).where(eq(s.accounts.userId, st.userId));
        await tx.delete(s.passkeys).where(eq(s.passkeys.userId, st.userId));
        await tx.delete(s.userDevices).where(eq(s.userDevices.userId, st.userId));
        await tx.delete(s.memberships).where(eq(s.memberships.userId, st.userId));
        await tx.update(s.users).set({ email: `erased-${st.userId}@erased.educom.invalid`, name: "Erased student", phone: null, username: null, displayUsername: null, startingPassword: null,
          image: null, deletedAt: st.deletedAt ?? now, lastLoginLat: null, lastLoginLon: null, lastLoginCity: null, lastLoginCountry: null }).where(eq(s.users.id, st.userId));
      }
      await tx.update(s.erasures).set({ status: "erased", doneAt: now }).where(eq(s.erasures.id, e.id));
      await tx.insert(s.auditLogs).values({ schoolId: e.schoolId, action: "students.erased", entity: "student", entityId: st.id, meta: { erasureId: e.id } });
    });
    erased++;
  }
  return { erased, held };
}

export const erasuresOf = (schoolId: string) => db.select({ e: s.erasures, st: s.students }).from(s.erasures).innerJoin(s.students, eq(s.students.id, s.erasures.studentId))
  .where(and(eq(s.erasures.schoolId, schoolId), ne(s.erasures.status, "recovered")));
