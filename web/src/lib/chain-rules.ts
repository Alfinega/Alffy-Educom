/**
 * The approval chain above a school (spec 3.1 and decision 8). Pure functions, unit-tested in tests/chain.test.ts,
 * shared by the safety-controls page, the platform console and the dashboards.
 *
 * Kill switch levels:
 *   0  whole platform     a System Master asks, a second System Master approves; lifted by both Masters
 *   1  one region         a System Admin (or Master) asks, a System Master approves; lifted by a System Master
 *   2  one school frozen  a System Admin, at once (an Institution Admin can't freeze their own school)
 *   3  one feature        a System Admin (platform or school) or an Institution Admin (own school), at once
 *   4  one user           strikes, see /users
 *
 * ASSUMPTION: the spec asks for "biometric + OTP" on level 0. Browsers can't prove a fingerprint to us yet, so
 * level 0 instead needs both Masters signed in with two-step codes (System staff can't use EDUCOM without them).
 */

export type SysRole = "system_master" | "system_admin" | "system_operator" | null;
export type Person = { id: string; systemRole: SysRole };

export const SYSTEM_ROLE_LABEL: Record<NonNullable<SysRole>, string> = {
  system_master: "System Master",
  system_admin: "System Admin",
  system_operator: "System Operator",
};

/** System Operator job functions (spec 3.1). Each sees the platform console read-only plus the audit log. */
export const OPERATOR_FUNCTIONS: Record<string, { label: string; duty: string }> = {
  dba: { label: "Database Admin", duty: "Keeps the databases healthy and is the second person on any data recovery." },
  security: { label: "Security Officer", duty: "Watches sign-ins, kill switches and the audit log for anything unusual." },
  support: { label: "Support Engineer", duty: "Helps schools with problems. Signing in as a user needs a System Admin and a System Master." },
  data_entry: { label: "Data Entry", duty: "Loads data for schools during onboarding, through the bulk import tools." },
};

export const isSystemStaff = (r: SysRole) => r === "system_master" || r === "system_admin";

/** Why this person can't ask for a level 0 or 1 switch, or null. */
export function wideSwitchRequestProblem(level: number, who: Person): string | null {
  if (level === 0) return who.systemRole === "system_master" ? null : "Only a System Master can ask to switch off the whole platform.";
  if (level === 1) return isSystemStaff(who.systemRole) ? null : "Only a System Admin or System Master can ask to switch off a region.";
  return "Levels 0 and 1 only.";
}

/** Why this person can't approve a pending level 0 or 1 switch, or null. */
export function wideSwitchApprovalProblem(level: number, approver: Person, requestedBy: string): string | null {
  if (approver.systemRole !== "system_master") return "Only a System Master can approve this.";
  if (approver.id === requestedBy) return level === 0 ? "A second System Master must approve." : "Someone other than the person who asked must approve.";
  return null;
}

/**
 * What happens when this person presses "switch back on" for a level 0 or 1 switch.
 * Returns "lift", "ask" (level 0: first Master asks, a second must confirm), or a refusal message.
 */
export function wideLiftStep(level: number, who: Person, liftRequestedBy: string | null): "lift" | "ask" | string {
  if (who.systemRole !== "system_master") return "Only a System Master can switch this back on.";
  if (level === 1) return "lift";
  if (!liftRequestedBy) return "ask";
  if (liftRequestedBy === who.id) return "A second System Master must confirm switching the platform back on.";
  return "lift";
}

/** Fee payouts: escrow is released to a school by EDUCOM finance (a System Admin or Master), never by the school. */
export function payoutApprovalProblem(who: Person): string | null {
  return isSystemStaff(who.systemRole) ? null : "Only EDUCOM (a System Admin or System Master) can release a payout from escrow.";
}

/** A switch applies to a school if it is the school's own, its region's, or platform-wide. */
export function switchApplies(k: { schoolId: string | null; region: string | null; status: string; liftedAt: Date | null }, school: { id: string; country: string }): boolean {
  if (k.status !== "active" || k.liftedAt) return false;
  if (k.schoolId) return k.schoolId === school.id;
  if (k.region) return k.region === school.country;
  return true;
}
