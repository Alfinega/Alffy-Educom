/*
 * Who may add which accounts (C-EDU-027, decision D-EDU-065). Pure functions, unit-tested in tests/add-user.test.ts.
 *
 * Owner's ask (21 Dec 2026): every role from System Master down to HOD can add user accounts, and
 * "system admin to hod can add both staff and students". The rule:
 *   - You add only roles below your own level (RANK in rbac.ts). A System Master, at the top, can add any role,
 *     except that only the platform owner's own account adds another System Master (owner's choice, 21 Dec 2026).
 *   - Only System Masters and System Admins add Institution Admins (owner's choice, 21 Dec 2026).
 *   - HOD and above can add accounts; staff, parents and students can't.
 *   - School roles go into the school you have open. Platform roles (System Admin, System Operator) are added
 *     only by a System Master or System Admin.
 *   - An HOD adds staff only into their own department(s), and students anywhere they can see.
 *   - Anyone limited to some campuses adds staff and students only on those campuses.
 * Parents are not added here: they come with a student's enrolment (guardians) or from Settings.
 */
import { pickCampus } from "./campus-rules";
import { RANK, rankOf, type Role, type SystemRole } from "./rbac";

export const NEW_ROLES = ["system_master", "system_admin", "system_operator", "institution_admin", "hod", "staff", "student"] as const;
export type NewRole = (typeof NEW_ROLES)[number];
export const SYSTEM_NEW_ROLES = ["system_master", "system_admin", "system_operator"] as const;
export const STAFF_NEW_ROLES = ["institution_admin", "hod", "staff"] as const;

export const NEW_ROLE_LABEL: Record<NewRole, string> = {
  system_master: "System Master", system_admin: "System Admin", system_operator: "System Operator",
  institution_admin: "Institution Admin", hod: "Head of Department", staff: "Staff", student: "Student",
};

export type Adder = {
  systemRole: SystemRole;
  memberships: { role: Role; department: string | null; campusId: string | null }[];
  /** True only for the platform owner's own account (EDUCOM_OWNER_EMAILS). Only the owner adds System Masters. */
  isOwner?: boolean;
};

/** "a Staff", "an Institution Admin". */
const withArticle = (r: NewRole) => `${/^[AEIOU]/.test(NEW_ROLE_LABEL[r]) ? "an" : "a"} ${NEW_ROLE_LABEL[r]}`;

export const isSystemNewRole = (r: string): r is (typeof SYSTEM_NEW_ROLES)[number] => (SYSTEM_NEW_ROLES as readonly string[]).includes(r);

/** The lowest level that may add accounts at all. */
export const MIN_ADDER_RANK = RANK.hod;

/** Roles this person may add, highest first. Empty when they may add none. */
export function addableRoles(a: Adder): NewRole[] {
  const rank = rankOf(a.memberships, a.systemRole);
  if (rank < MIN_ADDER_RANK) return [];
  const platform = a.systemRole === "system_master" || a.systemRole === "system_admin";
  return NEW_ROLES.filter((r) => {
    if (isSystemNewRole(r) && !platform) return false;
    if (r === "system_master") return a.systemRole === "system_master" && !!a.isOwner;
    if (r === "institution_admin" && !platform) return false;
    if (a.systemRole === "system_master") return true;
    return RANK[r] < rank;
  });
}

/** True when this person's school-level power comes only from being an HOD (no admin or EDUCOM role). */
export function isHodOnly(a: Adder): boolean {
  return !a.systemRole && !a.memberships.some((m) => m.role === "institution_admin") && a.memberships.some((m) => m.role === "hod");
}

export function hodDepartments(a: Adder): string[] {
  return [...new Set(a.memberships.filter((m) => m.role === "hod" && m.department).map((m) => m.department as string))];
}

/**
 * Why this person can't add a staff-type account with these details, or null.
 * campusLimit is campusLimit(memberships, systemRole) for the adder; the returned campusId is where the account goes.
 */
export function staffAddProblem(
  a: Adder,
  v: { role: string; department: string | null; campusId: string | null; finance: boolean },
  campusLimitIds: string[] | null,
): { error: string } | { campusId: string | null } {
  if (!(STAFF_NEW_ROLES as readonly string[]).includes(v.role)) return { error: "Choose a staff role." };
  if (v.role === "institution_admin" && a.systemRole !== "system_master" && a.systemRole !== "system_admin") return { error: "Only a System Admin or System Master can add an Institution Admin." };
  if (!addableRoles(a).includes(v.role as NewRole)) return { error: `You can't add ${withArticle(v.role as NewRole)}: you can only add roles below your own level.` };
  if (v.role === "hod" && !v.department) return { error: "An HOD needs a department." };
  if (isHodOnly(a)) {
    const mine = hodDepartments(a);
    if (!v.department || !mine.includes(v.department)) return { error: `As an HOD you can add staff only to your own department${mine.length > 1 ? "s" : ""} (${mine.join(", ") || "none set"}).` };
    if (v.finance) return { error: "Only an Institution Admin can give finance access." };
  }
  const c = pickCampus(v.campusId, campusLimitIds);
  if ("error" in c) return c;
  return { campusId: c.campusId };
}

/** Why this person can't add a student, or null. streamVisible says whether the chosen class is within their reach. */
export function studentAddProblem(a: Adder, streamVisible: boolean): string | null {
  if (!addableRoles(a).includes("student")) return "You can't add students.";
  if (!streamVisible) return "You can only add students to classes on your own campus.";
  return null;
}

/**
 * Why a platform account can't be given to an email that already has an EDUCOM account, or null.
 * A new email always works. An existing person keeps their password; they may be raised to a platform role only if
 * they have none yet, so this page never demotes or swaps someone's platform role.
 */
export function systemAddProblem(a: Adder, role: string, existing: { systemRole: SystemRole } | null): string | null {
  if (!isSystemNewRole(role)) return "Choose a platform role.";
  if (role === "system_master" && a.systemRole === "system_master" && !a.isOwner) return "Only the platform owner's account can add a System Master.";
  if (!addableRoles(a).includes(role)) return `You can't add ${withArticle(role)}: you can only add roles below your own level.`;
  if (existing?.systemRole) return "That person already has an EDUCOM platform role.";
  return null;
}

/** The platform owner's sign-in emails, from EDUCOM_OWNER_EMAILS (comma separated). Empty means nobody can add a System Master. */
export function ownerEmails(raw: string | undefined): string[] {
  return (raw ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
}
