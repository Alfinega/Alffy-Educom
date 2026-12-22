/**
 * Rules for support sign-in ("impersonation"), decision 18 in the spec digest. Pure functions, so they are
 * unit-tested and shared by the server actions, the Better Auth plugin and the pages.
 *
 * - Only System Admins and System Masters can ask for it. Institution Admins and everyone else can't.
 * - Two people approve: the requester and a different System Admin or System Master, and at least one of
 *   the two is a System Master ("System Master plus System Admin").
 * - A written reason and a time limit (5 to 60 minutes) are required. One request gives one session.
 * - Nobody can sign in as EDUCOM staff (a System role), as themselves, or as someone locked platform-wide.
 * - While signed in as someone, passwords, two-step sign-in, sessions, emails and API keys can't be changed.
 */

export type SysRole = "system_master" | "system_admin" | "system_operator" | null;

export const MIN_MINUTES = 5;
export const MAX_MINUTES = 60; // ASSUMPTION: the spec asks for "a time limit" without a number; Better Auth's default is one hour.
/** ASSUMPTION: a request that isn't approved and used within 24 hours lapses and must be asked for again. */
export const REQUEST_VALID_HOURS = 24;

export const canRequest = (role: SysRole) => role === "system_master" || role === "system_admin";

/** Why a target can't be signed in as, or null if they can. */
export function targetProblem(requesterId: string, target: { id: string; systemRole: SysRole; deletedAt: Date | null } | undefined | null): string | null {
  if (!target || target.deletedAt) return "There is no active account with that email.";
  if (target.id === requesterId) return "You can't sign in as yourself.";
  if (target.systemRole) return "EDUCOM staff accounts can't be signed in as. Ask them directly.";
  return null;
}

/** Why this person can't approve the request, or null if they can. */
export function approvalProblem(approver: { id: string; systemRole: SysRole }, requester: { id: string; systemRole: SysRole }): string | null {
  if (!canRequest(approver.systemRole)) return "Only a System Admin or System Master can approve this.";
  if (approver.id === requester.id) return "A second person must approve your request.";
  if (approver.systemRole !== "system_master" && requester.systemRole !== "system_master") return "One of the two people must be a System Master.";
  return null;
}

export type ReqState = { status: string; validUntil: Date; endsAt: Date | null };

/** A request's status as of now: pending/approved ones past their window have lapsed, active ones past their end are over. */
export function effectiveStatus(r: ReqState, now = new Date()): string {
  if ((r.status === "pending" || r.status === "approved") && r.validUntil <= now) return "expired";
  if (r.status === "active" && r.endsAt && r.endsAt <= now) return "ended";
  return r.status;
}

/** Why the requester can't start the session now, or null. */
export function startProblem(r: ReqState & { requestedBy: string }, userId: string, now = new Date()): string | null {
  if (r.requestedBy !== userId) return "Only the person who asked can use this approval.";
  const st = effectiveStatus(r, now);
  if (st === "pending") return "This request is still waiting for a second approval.";
  if (st === "expired") return "This approval has lapsed. Ask again.";
  if (st !== "approved") return "This approval has already been used or closed.";
  return null;
}

/**
 * Better Auth endpoints that change who can get into an account. Refused during a support session,
 * so whoever is signed in as someone can't take the account over or lock its owner out.
 */
const BLOCKED = [
  /^\/change-password/, /^\/set-password/, /^\/change-email/, /^\/update-user/, /^\/delete-user/,
  /^\/two-factor\//, /^\/api-key\//, /^\/revoke-session/, /^\/revoke-other-sessions/, /^\/link-social/, /^\/unlink-account/,
  /^\/passkey\/(generate-register-options|verify-registration|delete-passkey|update-passkey)/,
  /^\/educom\/impersonation\/start/,
];
export const blockedWhileImpersonating = (path: string) => BLOCKED.some((r) => r.test(path));

export const SUPPORT_SESSION_REFUSAL = "Not allowed during a support session: passwords, passkeys, two-step sign-in, sessions, email and API keys stay with the account owner.";
