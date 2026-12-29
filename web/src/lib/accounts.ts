import "server-only";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db, schema as s, type Tx } from "@/db";
import { Forbidden, refuseInSupportSession, requireCtx, type Ctx } from "./auth";
import { addableRoles, ownerEmails, staffAddProblem, studentAddProblem, systemAddProblem, type Adder } from "./add-user-rules";
import { campusLimit } from "./campus-rules";
import { ownCampusId } from "./campuses";
import { assertWithinPlan } from "./billing";
import { createUserWithPassword } from "./credentials";
import { tempPassword } from "./authority";
import { audit } from "./audit";
import { UserError } from "./errors";
import { activeYear, todayUG, visibleStreamIds } from "./queries";
import { under13Problem } from "./consent-rules";
import { enrolInTx } from "./enrol";
import { quickStudentToEnrolment, type QuickStudentInput } from "./validation";
import { isPlaceholderEmail } from "./student-login-rules";
import { emit } from "./webhooks";

/**
 * Add user (C-EDU-027). Each function re-checks who may add what (add-user-rules.ts) and writes one audit row
 * with who added the account. A new login always gets a fresh temporary password that is shown once and must be
 * changed at first sign-in (decision D-EDU-012); an email that already has an EDUCOM account keeps its password
 * (one login across schools, decision 22).
 */

export type AddCtx = Pick<Ctx, "user" | "school" | "memberships" | "impersonation" | "readOnly">;

export const adderOf = (ctx: Pick<Ctx, "user" | "memberships">): Adder => ({
  systemRole: ctx.user.systemRole, memberships: ctx.memberships,
  isOwner: ctx.user.systemRole === "system_master" && ownerEmails(process.env.EDUCOM_OWNER_EMAILS).includes(ctx.user.email.toLowerCase()),
});

/** For actions: signed in, not read-only, not a support sign-in, and HOD or above. */
export async function requireAdder(): Promise<Ctx> {
  const ctx = await requireCtx();
  if (ctx.readOnly) throw new Forbidden(ctx.readOnly);
  refuseInSupportSession(ctx);
  if (!addableRoles(adderOf(ctx)).length) throw new Forbidden("Only HODs and above can add user accounts.");
  return ctx;
}

/** Streams this person may add students to: null for every class in the school. */
export async function studentStreamsInReach(ctx: AddCtx): Promise<string[] | null> {
  if (ctx.user.systemRole) return null;
  return visibleStreamIds(ctx);
}

const issued = (name: string, pw: string | null, extra = "") =>
  pw ? `Added ${name}.${extra} Temporary password: ${pw}  Give it to them privately. It is shown only once, and they must choose a new one when they first sign in.`
    : `Added ${name}.${extra} They already have an EDUCOM account, so they sign in with their existing password.`;

async function emailFree(email: string, q: Tx | typeof db = db) {
  const u = await q.query.users.findFirst({ where: eq(s.users.email, email) });
  if (u) throw new UserError("Another EDUCOM account already uses that email. Students need their own email.");
}

export async function addStaffAccount(ctx: AddCtx, v: { name: string; email: string; phone?: string; role: "institution_admin" | "hod" | "staff"; department?: string; campusId: string | null; finance: boolean }) {
  const campusId = await ownCampusId(ctx.school.id, v.campusId);
  const r = staffAddProblem(adderOf(ctx), { role: v.role, department: v.department ?? null, campusId, finance: v.finance }, campusLimit(ctx.memberships, ctx.user.systemRole));
  if ("error" in r) throw new Forbidden(r.error);
  return db.transaction(async (tx) => {
    let user = await tx.query.users.findFirst({ where: eq(s.users.email, v.email) });
    if (user?.deletedAt) throw new UserError("That email belongs to a closed account. Ask EDUCOM support.");
    if (user) {
      const same = await tx.query.memberships.findFirst({ where: and(eq(s.memberships.userId, user.id), eq(s.memberships.schoolId, ctx.school.id), eq(s.memberships.role, v.role)) });
      if (same) throw new UserError("That person already has this role here.");
    }
    const staffAlready = user && await tx.query.memberships.findFirst({ where: and(eq(s.memberships.userId, user.id), eq(s.memberships.schoolId, ctx.school.id), inArray(s.memberships.role, ["institution_admin", "hod", "staff"])) });
    if (!staffAlready) await assertWithinPlan(ctx.school.id, "staff", 1, tx);
    let pw: string | null = null;
    if (!user) {
      pw = tempPassword();
      user = await createUserWithPassword({ email: v.email, name: v.name, phone: v.phone ?? null }, pw, tx);
    }
    const [m] = await tx.insert(s.memberships).values({
      userId: user.id, schoolId: ctx.school.id, role: v.role, department: v.department ?? null, campusId: r.campusId, attributes: v.finance ? { finance: true } : {},
    }).returning();
    if (v.department) await tx.insert(s.departments).values({ schoolId: ctx.school.id, name: v.department }).onConflictDoNothing();
    await audit(ctx, "users.add", "user", user.id, { kind: "staff", role: v.role, email: v.email, department: v.department ?? null, campusId: r.campusId, finance: v.finance, membershipId: m.id, newAccount: !!pw, byRole: ctx.user.systemRole ?? ctx.memberships.map((x) => x.role) }, tx);
    return { userId: user.id, message: issued(v.name, pw) };
  });
}

export async function addSystemAccount(ctx: AddCtx, v: { name: string; email: string; role: "system_master" | "system_admin" | "system_operator"; systemFunction: string | null }) {
  return db.transaction(async (tx) => {
    let user = await tx.query.users.findFirst({ where: eq(s.users.email, v.email) });
    if (user?.deletedAt) throw new UserError("That email belongs to a closed account.");
    const problem = systemAddProblem(adderOf(ctx), v.role, user ? { systemRole: user.systemRole } : null);
    if (problem) throw new Forbidden(problem);
    const systemFunction = v.role === "system_operator" ? v.systemFunction : null;
    let pw: string | null = null;
    if (!user) {
      pw = tempPassword();
      user = await createUserWithPassword({ email: v.email, name: v.name }, pw, tx);
    }
    await tx.update(s.users).set({ systemRole: v.role, systemFunction }).where(eq(s.users.id, user.id));
    await audit(ctx, "users.add", "user", user.id, { kind: "platform", role: v.role, systemFunction, email: v.email, newAccount: !!pw, byRole: ctx.user.systemRole }, tx);
    return { userId: user.id, message: issued(v.name, pw, v.role === "system_operator" ? "" : " They must set up two-step sign-in before they can use EDUCOM.") };
  });
}

async function giveLogin(tx: Tx, ctx: AddCtx, student: { id: string; firstName: string; lastName: string; dateOfBirth: string; consents: { dataPrivacy?: boolean | null } | null }, email: string) {
  const young = under13Problem(student.dateOfBirth, student.consents, todayUG());
  if (young) throw new UserError(young);
  await emailFree(email, tx);
  const pw = tempPassword();
  const user = await createUserWithPassword({ email, name: `${student.firstName} ${student.lastName}` }, pw, tx);
  await tx.insert(s.memberships).values({ userId: user.id, schoolId: ctx.school.id, role: "student" });
  const done = await tx.update(s.students).set({ userId: user.id }).where(and(eq(s.students.id, student.id), isNull(s.students.userId))).returning({ id: s.students.id });
  if (!done.length) throw new UserError("That student already has a sign-in.");
  return { user, pw };
}

/** Puts a real email on a student login that was made without one (C-EDU-052). The username keeps working too. */
async function giveEmail(tx: Tx, userId: string, email: string) {
  const u = await tx.query.users.findFirst({ where: eq(s.users.id, userId) });
  if (!u || !isPlaceholderEmail(u.email)) throw new UserError("That student already has a sign-in with an email.");
  await emailFree(email, tx);
  await tx.update(s.users).set({ email }).where(eq(s.users.id, userId));
  return u;
}

/** Gives an enrolled student their own login, or puts an email on the login they were given without one. */
export async function addStudentLogin(ctx: AddCtx, v: { studentId: string; email: string }) {
  const st = await db.query.students.findFirst({ where: and(eq(s.students.id, v.studentId), eq(s.students.schoolId, ctx.school.id)) });
  if (!st) throw new UserError("Student not found.");
  if (st.userId) {
    const reach0 = await studentStreamsInReach(ctx);
    const mine0 = await db.select({ streamId: s.enrolments.streamId }).from(s.enrolments).where(eq(s.enrolments.studentId, st.id));
    const problem0 = studentAddProblem(adderOf(ctx), reach0 === null || mine0.some((m) => reach0.includes(m.streamId)));
    if (problem0) throw new Forbidden(problem0);
    return db.transaction(async (tx) => {
      const u = await giveEmail(tx, st.userId!, v.email);
      await audit(ctx, "users.add", "user", u.id, { kind: "student_email", role: "student", email: v.email, studentId: st.id, byRole: ctx.user.systemRole ?? ctx.memberships.map((x) => x.role) }, tx);
      return { userId: u.id, message: `${st.firstName} ${st.lastName} can now also sign in with ${v.email}, using the same password.` };
    });
  }
  const reach = await studentStreamsInReach(ctx);
  const mine = await db.select({ streamId: s.enrolments.streamId }).from(s.enrolments).where(eq(s.enrolments.studentId, st.id));
  const problem = studentAddProblem(adderOf(ctx), reach === null || mine.some((m) => reach.includes(m.streamId)));
  if (problem) throw new Forbidden(problem);
  return db.transaction(async (tx) => {
    const { user, pw } = await giveLogin(tx, ctx, st, v.email);
    await audit(ctx, "users.add", "user", user.id, { kind: "student_login", role: "student", email: v.email, studentId: st.id, studentNo: st.studentNo, newAccount: true, byRole: ctx.user.systemRole ?? ctx.memberships.map((x) => x.role) }, tx);
    return { userId: user.id, message: issued(`${st.firstName} ${st.lastName}`, pw) };
  });
}

/** Enrols a new student (shared enrolment rules and plan limit) and, when an email is given, gives them a sign-in. */
export async function addStudent(ctx: AddCtx, v: QuickStudentInput) {
  const reach = await studentStreamsInReach(ctx);
  const problem = studentAddProblem(adderOf(ctx), reach === null || reach.includes(v.streamId));
  if (problem) throw new Forbidden(problem);
  const year = await activeYear(ctx.school.id);
  if (!year) throw new UserError("Set an active academic year in Settings first.");
  const enrolment = quickStudentToEnrolment(v);
  const res = await db.transaction(async (tx) => {
    const stu = await enrolInTx(tx, ctx, enrolment, year, { via: "add_user" });
    const name = `${stu.firstName} ${stu.lastName}`;
    // enrolInTx has already made their login (username and starting password); an email given here is added to it.
    if (v.email && stu.userId) await giveEmail(tx, stu.userId, v.email);
    await audit(ctx, "users.add", "user", stu.userId, { kind: "student", role: "student", email: v.email ?? null, username: stu.login?.username ?? null, studentId: stu.id, studentNo: stu.studentNo, login: true, newAccount: true, byRole: ctx.user.systemRole ?? ctx.memberships.map((x) => x.role) }, tx);
    const login = stu.login ? ` Username: ${stu.login.username}${v.email ? ` (or ${v.email})` : ""}. Starting password: ${stu.login.password}  They must choose a new one when they first sign in. You can print it again from the student's page until then.` : "";
    const young = under13Problem(v.dateOfBirth, enrolment.consent, todayUG()) ? " They are under 13, so they can't sign in until a parent agrees to the school keeping their records." : "";
    return { studentId: stu.id, message: `Enrolled ${name} as ${stu.studentNo}.${login}${young}` };
  });
  await emit(ctx.school.id, "student.enrolled", { studentId: res.studentId, via: "add_user" });
  return res;
}
