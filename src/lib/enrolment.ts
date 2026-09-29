// Enrolment flow domain rules (spec §4.1 admissions pipeline + §4.3 wizard).
// Pure helpers — unit-tested, no DB access. DB scoping lives in API routes.

import type { Role } from "@/lib/permissions";

export const APPLICATION_STATUSES = [
  "APPLIED",
  "UNDER_REVIEW",
  "DOCS_MISSING",
  "INTERVIEW_SET",
  "INTERVIEW_DONE",
  "PAYMENT_PENDING",
  "ENROLLED",
  "REJECTED",
  "WITHDRAWN",
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const ENROLMENT_STATUSES = [
  "DRAFT",
  "CONSENT_GIVEN",
  "PENDING",
  "ACTIVE",
  "SUSPENDED",
  "GRADUATED",
  "WITHDRAWN",
] as const;

export type EnrolmentStatus = (typeof ENROLMENT_STATUSES)[number];

// Admissions pipeline transitions (forward-only except DOCS_MISSING loop
// and terminal REJECTED/WITHDRAWN reachable from any non-terminal state).
const APPLICATION_EDGES: Record<string, string[]> = {
  APPLIED: ["UNDER_REVIEW", "REJECTED", "WITHDRAWN"],
  UNDER_REVIEW: ["DOCS_MISSING", "INTERVIEW_SET", "REJECTED", "WITHDRAWN"],
  DOCS_MISSING: ["UNDER_REVIEW", "REJECTED", "WITHDRAWN"],
  INTERVIEW_SET: ["INTERVIEW_DONE", "REJECTED", "WITHDRAWN"],
  INTERVIEW_DONE: ["PAYMENT_PENDING", "REJECTED", "WITHDRAWN"],
  PAYMENT_PENDING: ["ENROLLED", "REJECTED", "WITHDRAWN"],
  ENROLLED: [],
  REJECTED: [],
  WITHDRAWN: [],
};

export function isValidApplicationStatus(s: string): s is ApplicationStatus {
  return (APPLICATION_STATUSES as readonly string[]).includes(s);
}

export function canTransitionApplication(
  from: ApplicationStatus,
  to: ApplicationStatus
): boolean {
  if (from === to) return false;
  return (APPLICATION_EDGES[from] ?? []).includes(to);
}

// Enrolment wizard transitions. DRAFT requires all three consents to reach
// CONSENT_GIVEN (enforced in API via canGiveConsent); machine itself only
// gates the edge ordering.
const ENROLMENT_EDGES: Record<string, string[]> = {
  DRAFT: ["CONSENT_GIVEN", "WITHDRAWN"],
  CONSENT_GIVEN: ["PENDING", "ACTIVE", "WITHDRAWN"],
  PENDING: ["ACTIVE", "WITHDRAWN"],
  ACTIVE: ["SUSPENDED", "GRADUATED", "WITHDRAWN"],
  SUSPENDED: ["ACTIVE", "WITHDRAWN"],
  GRADUATED: [],
  WITHDRAWN: [],
};

export function isValidEnrolmentStatus(s: string): s is EnrolmentStatus {
  return (ENROLMENT_STATUSES as readonly string[]).includes(s);
}

export function canTransitionEnrolment(
  from: EnrolmentStatus,
  to: EnrolmentStatus
): boolean {
  if (from === to) return false;
  return (ENROLMENT_EDGES[from] ?? []).includes(to);
}

export function canGiveConsent(input: {
  consentEnrolment: boolean;
  consentPrivacy: boolean;
  consentMedia: boolean;
}): boolean {
  return input.consentEnrolment && input.consentPrivacy && input.consentMedia;
}

// Auto Student ID: EDU-<year>-<6 alphanumerics>. Uniqueness is enforced by
// the DB unique constraint — callers retry on conflict.
export function generateStudentIdNumber(year?: number): string {
  const y = year ?? new Date().getFullYear();
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  const rand: () => number =
    typeof crypto !== "undefined" && "getRandomValues" in crypto
      ? () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32
      : Math.random;
  for (let i = 0; i < 6; i += 1) {
    suffix += alphabet[Math.floor(rand() * alphabet.length)];
  }
  return `EDU-${y}-${suffix}`;
}

// RBAC for the enrolment flow (spec §3 matrix):
// manage = create/review/move pipeline + change enrolment status (staff lane).
// Teachers see their own class only (enforced in queries); students apply for
// themselves; parents read within their institution (child scoping follows
// the guardian link — API filters by guardian email where available).
const ENROLMENT_MANAGERS: Role[] = [
  "system_master",
  "system_admin",
  "institution_admin",
  "hod",
];

export function canManageEnrolments(role: Role): boolean {
  return ENROLMENT_MANAGERS.includes(role);
}

export function canTeachEnrolments(role: Role): boolean {
  return role === "teacher" || canManageEnrolments(role);
}

export function canApplyForEnrolment(role: Role): boolean {
  return role === "student" || canManageEnrolments(role);
}
