// Course catalog domain rules (spec §4.1 academic + §4.5 resources).
// Pure helpers — unit-tested, no DB access.

import type { Role } from "@/lib/permissions";

export const COURSE_STATUSES = ["DRAFT", "PUBLISHED", "ARCHIVED"] as const;
export type CourseStatus = (typeof COURSE_STATUSES)[number];

export const COURSE_ENROLMENT_STATUSES = [
  "ENROLLED",
  "COMPLETED",
  "WITHDRAWN",
] as const;
export type CourseEnrolmentStatus =
  (typeof COURSE_ENROLMENT_STATUSES)[number];

const COURSE_EDGES: Record<string, string[]> = {
  DRAFT: ["PUBLISHED", "ARCHIVED"],
  PUBLISHED: ["DRAFT", "ARCHIVED"],
  ARCHIVED: [],
};

export function isValidCourseStatus(s: string): s is CourseStatus {
  return (COURSE_STATUSES as readonly string[]).includes(s);
}

export function canTransitionCourse(
  from: CourseStatus,
  to: CourseStatus
): boolean {
  if (from === to) return false;
  return (COURSE_EDGES[from] ?? []).includes(to);
}

export function isValidCourseEnrolmentStatus(
  s: string
): s is CourseEnrolmentStatus {
  return (COURSE_ENROLMENT_STATUSES as readonly string[]).includes(s);
}

// Course enrolment is one-way: ENROLLED → COMPLETED | WITHDRAWN.
export function canTransitionCourseEnrolment(
  from: CourseEnrolmentStatus,
  to: CourseEnrolmentStatus
): boolean {
  if (from === to) return false;
  return from === "ENROLLED" && (to === "COMPLETED" || to === "WITHDRAWN");
}

// RBAC (spec §3 matrix — Curriculum Setup row):
// Master/SysAdmin full; InstAdmin full in own institution; HOD dept-scoped;
// Teacher own class/courses; students/parents read + self-enrol into
// PUBLISHED courses. Institution scoping is enforced in queries.
const COURSE_MANAGERS: Role[] = [
  "system_master",
  "system_admin",
  "institution_admin",
  "hod",
  "teacher",
];

export function canManageCourses(role: Role): boolean {
  return COURSE_MANAGERS.includes(role);
}

export function canEnrolInCourse(role: Role): boolean {
  // Staff may also self-enrol (professional development); everyone except
  // operators/parents-through-child path can enrol. Parents purchase for
  // children — handled as a future marketplace flow, not self-enrolment.
  return role === "student" || role === "teacher" || canManageCourses(role);
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
