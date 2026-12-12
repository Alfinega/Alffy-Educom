export const PERMS = [
  "admissions.manage", "students.manage", "students.view",
  "grades.enter", "grades.publish", "grades.correct", "promotion.run",
  "fees.manage", "fees.record", "fees.view",
  "settings.manage", "members.manage", "audit.view", "portal",
  "attendance.mark", "timetable.view", "timetable.manage", "announce.send", "announce.view",
] as const;
export type Perm = (typeof PERMS)[number];

export type Role = "institution_admin" | "hod" | "staff" | "student" | "parent";
export type SystemRole = "system_master" | "system_admin" | "system_operator" | null;
export type MembershipLike = { role: Role; department: string | null; attributes: { finance?: boolean } };

const isFinance = (m: MembershipLike) => m.department === "Finance" || !!m.attributes.finance;

/** Permissions a membership grants in its school. Scope (department, class) is checked separately. */
export function permsFor(memberships: MembershipLike[], systemRole: SystemRole): Set<Perm> {
  const p = new Set<Perm>();
  if (systemRole === "system_master" || systemRole === "system_admin") PERMS.forEach((x) => x !== "portal" && p.add(x));
  if (systemRole === "system_operator") p.add("audit.view");
  for (const m of memberships) {
    switch (m.role) {
      case "institution_admin":
        PERMS.forEach((x) => x !== "portal" && p.add(x));
        break;
      case "hod":
        ["students.view", "grades.enter", "grades.publish", "grades.correct", "attendance.mark", "timetable.view", "announce.send", "announce.view"].forEach((x) => p.add(x as Perm));
        // Decision 9: a Finance HOD (bursar) gets the full finance module except provider settings.
        if (isFinance(m)) ["fees.manage", "fees.record", "fees.view"].forEach((x) => p.add(x as Perm));
        break;
      case "staff":
        ["students.view", "grades.enter", "attendance.mark", "timetable.view", "announce.view"].forEach((x) => p.add(x as Perm));
        if (isFinance(m)) ["fees.record", "fees.view"].forEach((x) => p.add(x as Perm));
        break;
      case "student":
      case "parent":
        p.add("portal");
        p.add("announce.view");
        break;
    }
  }
  return p;
}

export const ROLE_LABEL: Record<Role, string> = {
  institution_admin: "Institution Admin",
  hod: "Head of Department",
  staff: "Staff",
  student: "Student",
  parent: "Parent / Guardian",
};
