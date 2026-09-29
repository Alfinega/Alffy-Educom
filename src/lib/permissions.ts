// Canonical 8-role hierarchy (spec §3, as refined: teaching role is named
// Teacher — "Staff" is reserved for non-teaching function roles).
// Higher rank = more authority. Parent is relational, not hierarchical.
export const ROLES = [
  "system_master",
  "system_admin",
  "system_operator",
  "institution_admin",
  "hod",
  "teacher",
  "student",
  "parent",
] as const;

export type Role = (typeof ROLES)[number];

const RANK: Record<Role, number> = {
  system_master: 7,
  system_admin: 6,
  system_operator: 5,
  institution_admin: 4,
  hod: 3,
  teacher: 2,
  student: 1,
  parent: 0,
};

export function rank(role: Role): number {
  return RANK[role];
}

export function isValidRole(role: string): role is Role {
  return (ROLES as readonly string[]).includes(role);
}

// Platform-wide admin roles (Better Auth admin plugin `adminRoles`).
export const PLATFORM_ADMIN_ROLES: Role[] = ["system_master", "system_admin"];

// Function attributes for system_operator (Operator is a category, not a
// single role — functions scope what an operator may touch).
export const OPERATOR_FUNCTIONS = [
  "db-admin",
  "data-entrant",
  "security",
  "support",
] as const;

export type OperatorFunction = (typeof OPERATOR_FUNCTIONS)[number];

export function isValidOperatorFunction(fn: string): fn is OperatorFunction {
  return (OPERATOR_FUNCTIONS as readonly string[]).includes(fn);
}

export function hasFunction(
  user: { role: Role; operatorFunctions?: string[] | null },
  fn: OperatorFunction
): boolean {
  return user.role === "system_operator" && (user.operatorFunctions ?? []).includes(fn);
}

// Impersonation policy (security-impersonation.md, owner-locked):
// strictly downward by rank, same institution (master is platform-wide and
// exempt), never targeting system_master (except by system_master).
// Parent accounts hold payment instruments: only institution_admin and
// above may impersonate them.
export function canImpersonate(
  actor: { role: Role; institutionId: string | null },
  target: { role: Role; institutionId: string | null }
): { ok: true } | { ok: false; reason: string } {
  if (actor.role === target.role && actor.role !== "system_master")
    return { ok: false, reason: "Cannot impersonate a peer role" };
  if (target.role === "system_master" && actor.role !== "system_master")
    return { ok: false, reason: "System Master cannot be impersonated" };
  if (RANK[actor.role] <= RANK[target.role] && actor.role !== "system_master")
    return { ok: false, reason: "Impersonation is strictly downward" };
  if (
    target.role === "parent" &&
    RANK[actor.role] < RANK["institution_admin"]
  )
    return {
      ok: false,
      reason: "Parent accounts may only be impersonated from Institution Admin up",
    };
  if (
    actor.role !== "system_master" &&
    actor.institutionId !== target.institutionId
  )
    return { ok: false, reason: "Cross-institution impersonation is blocked" };
  return { ok: true };
}
