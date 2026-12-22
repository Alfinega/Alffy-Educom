import "server-only";
import { and, count, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { isSystemStaff } from "./chain-rules";

export type Waiting = { label: string; count: number; href: string; note?: string };

const n = (r: { n: number }[]) => Number(r[0]?.n ?? 0);

/**
 * Everything in the approval chains waiting for this person, in their active school and (for EDUCOM staff)
 * on the platform. Each item is something only someone at their level can move on.
 */
export async function waitingFor(ctx: Ctx): Promise<Waiting[]> {
  const sid = ctx.school.id;
  const out: Waiting[] = [];
  const isAdmin = ctx.roles.has("institution_admin") || isSystemStaff(ctx.user.systemRole);
  const hodDepts = ctx.memberships.filter((m) => m.role === "hod" && m.department).map((m) => m.department!);
  const jobs: Promise<void>[] = [];
  const add = (p: Promise<Waiting | null>) => jobs.push(p.then((w) => { if (w && w.count > 0) out.push(w); }));

  // Leave: the HOD first, then the Institution Admin (spec 12.3). Admins can also decide pending ones directly.
  if (isAdmin) {
    add(db.select({ n: count() }).from(s.leaveRequests).where(and(eq(s.leaveRequests.schoolId, sid), inArray(s.leaveRequests.status, ["pending", "hod_approved"])))
      .then((r) => ({ label: "Leave requests to decide", count: n(r), href: "/hr" })));
  } else if (hodDepts.length && ctx.perms.has("leave.approve")) {
    add(db.select({ n: count() }).from(s.leaveRequests).innerJoin(s.memberships, eq(s.memberships.id, s.leaveRequests.membershipId))
      .where(and(eq(s.leaveRequests.schoolId, sid), eq(s.leaveRequests.status, "pending"), inArray(s.memberships.department, hodDepts), ne(s.memberships.userId, ctx.user.id)))
      .then((r) => ({ label: "Leave requests from your department", count: n(r), href: "/hr" })));
  }

  // Payroll: Finance HOD signs off the draft, then the Institution Admin approves (two different people).
  if (ctx.perms.has("payroll.manage")) {
    add(db.select({ n: count() }).from(s.payrollRuns).where(and(eq(s.payrollRuns.schoolId, sid), eq(s.payrollRuns.status, "draft")))
      .then((r) => ({ label: "Payroll drafts for finance sign-off", count: n(r), href: "/payroll" })));
  }
  if (ctx.perms.has("payroll.approve")) {
    add(db.select({ n: count() }).from(s.payrollRuns).where(and(eq(s.payrollRuns.schoolId, sid), eq(s.payrollRuns.status, "finance_approved"), ne(s.payrollRuns.financeBy, ctx.user.id)))
      .then((r) => ({ label: "Payroll waiting for final approval", count: n(r), href: "/payroll" })));
  }

  // Results: marks submitted by teachers wait for an HOD (their department) or the admin to publish.
  if (ctx.perms.has("grades.publish")) {
    const deptFilter = !isAdmin && hodDepts.length ? inArray(s.subjects.department, hodDepts) : undefined;
    add(db.select({ n: sql<number>`count(distinct (${s.assessments.streamId}, ${s.assessments.subjectId}))` }).from(s.assessments)
      .innerJoin(s.subjects, eq(s.subjects.id, s.assessments.subjectId))
      .where(and(eq(s.assessments.schoolId, sid), eq(s.assessments.status, "submitted"), deptFilter))
      .then((r) => ({ label: "Class results to publish", count: n(r), href: "/grading" })));
  }

  if (ctx.perms.has("admissions.manage")) {
    add(db.select({ n: count() }).from(s.applications).where(and(eq(s.applications.schoolId, sid), inArray(s.applications.status, ["applied", "under_review", "interview_done"])))
      .then((r) => ({ label: "Applications waiting for a decision", count: n(r), href: "/admissions" })));
  }

  if (ctx.perms.has("market.manage")) {
    add(db.select({ n: count() }).from(s.listings).where(and(eq(s.listings.schoolId, sid), eq(s.listings.status, "pending_review")))
      .then((r) => ({ label: "Marketplace listings to review", count: n(r), href: "/market" })));
    add(db.select({ n: count() }).from(s.purchases).where(and(eq(s.purchases.schoolId, sid), eq(s.purchases.state, "DISPUTED")))
      .then((r) => ({ label: "Marketplace disputes to decide", count: n(r), href: "/market" })));
    add(db.select({ n: count() }).from(s.purchases).where(and(eq(s.purchases.schoolId, sid), isNotNull(s.purchases.appealedAt), isNull(s.purchases.appealOutcome), inArray(s.purchases.state, ["DISPUTE_RESOLVED_BUYER", "DISPUTE_RESOLVED_SELLER"])))
      .then((r) => ({ label: "Marketplace appeals to decide", count: n(r), href: "/market" })));
  }

  if (ctx.perms.has("wallet.manage")) {
    add(db.select({ n: count() }).from(s.walletTopups).where(and(eq(s.walletTopups.schoolId, sid), eq(s.walletTopups.status, "pending")))
      .then((r) => ({ label: "Wallet top-ups to confirm", count: n(r), href: "/wallet" })));
  }

  if (ctx.perms.has("safeguarding.manage")) {
    add(db.select({ n: count() }).from(s.safeguardingCases).where(and(eq(s.safeguardingCases.schoolId, sid), ne(s.safeguardingCases.status, "closed")))
      .then((r) => ({ label: "Open safeguarding cases", count: n(r), href: "/safeguarding", note: "Child safety comes first" })));
  }

  if (ctx.perms.has("alumni.manage")) {
    add(db.select({ n: count() }).from(s.transcriptRequests).where(and(eq(s.transcriptRequests.schoolId, sid), eq(s.transcriptRequests.status, "requested")))
      .then((r) => ({ label: "Transcript requests", count: n(r), href: "/alumni" })));
  }

  // Above the school: EDUCOM staff.
  if (isSystemStaff(ctx.user.systemRole)) {
    add(db.select({ n: count() }).from(s.impersonations).where(and(eq(s.impersonations.status, "pending"), ne(s.impersonations.requestedBy, ctx.user.id), sql`${s.impersonations.validUntil} > now()`))
      .then((r) => ({ label: "Support sign-in requests to approve", count: n(r), href: "/impersonation", note: ctx.user.systemRole === "system_master" ? undefined : "One approver must be a System Master" })));
    add(db.select({ n: count() }).from(s.settlements).where(eq(s.settlements.status, "scheduled"))
      .then((r) => ({ label: "School payouts to release from escrow", count: n(r), href: "/platform#payouts" })));
    add(db.select({ n: count() }).from(s.payoutAccounts).where(and(eq(s.payoutAccounts.status, "pending"), ne(s.payoutAccounts.requestedBy, ctx.user.id)))
      .then((r) => ({ label: "School payout accounts to check", count: n(r), href: "/platform#payout-accounts" })));
    add(db.select({ n: count() }).from(s.amlAlerts).where(eq(s.amlAlerts.status, "open"))
      .then((r) => ({ label: "Money-laundering alerts to review", count: n(r), href: "/platform/aml" })));
  }
  if (ctx.user.systemRole === "system_master") {
    add(db.select({ n: count() }).from(s.killSwitches).where(and(eq(s.killSwitches.status, "pending"), ne(s.killSwitches.by, ctx.user.id), isNull(s.killSwitches.liftedAt)))
      .then((r) => ({ label: "Region or platform switch-offs to approve", count: n(r), href: "/switches" })));
    add(db.select({ n: count() }).from(s.killSwitches).where(and(eq(s.killSwitches.status, "active"), isNull(s.killSwitches.liftedAt), eq(s.killSwitches.level, 0), ne(s.killSwitches.liftRequestedBy, ctx.user.id)))
      .then((r) => ({ label: "Platform switch-on to confirm", count: n(r), href: "/switches" })));
  }

  await Promise.all(jobs);
  return out;
}
