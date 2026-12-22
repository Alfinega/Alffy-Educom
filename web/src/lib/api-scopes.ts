import type { Perm } from "./rbac";

/** Every key starts with this, so leaked keys are easy to spot in code and logs. */
export const API_KEY_PREFIX = "edu_";

/**
 * Developer API scopes. A key can only do what its scopes allow AND what the person who made it
 * may do in that school right now (role, kill switches, strikes all still apply).
 */
export const API_SCOPES = {
  "school:read": { label: "School profile, years, terms, classes and subjects", perms: [] as Perm[] },
  "students:read": { label: "Student records and enrolment", perms: ["students.view"] as Perm[] },
  "results:read": { label: "Published results", perms: ["grades.enter", "grades.publish"] as Perm[] },
  "attendance:read": { label: "Attendance registers", perms: ["attendance.mark"] as Perm[] },
  "attendance:write": { label: "Mark attendance", perms: ["attendance.mark"] as Perm[] },
  "fees:read": { label: "Invoices and payments", perms: ["fees.view", "fees.manage"] as Perm[] },
  "timetable:read": { label: "Timetable", perms: ["timetable.view", "timetable.manage"] as Perm[] },
  "announcements:read": { label: "Announcements", perms: ["announce.view", "announce.send"] as Perm[] },
  "announcements:write": { label: "Post announcements (in-app only)", perms: ["announce.send"] as Perm[] },
  "classes:read": { label: "Online classes and staff meetings, and who attended", perms: ["learning.teach"] as Perm[] },
  "classes:write": { label: "Schedule and cancel online classes and staff meetings", perms: ["learning.teach"] as Perm[] },
  "todos:read": { label: "The key owner's to-dos", perms: ["announce.view"] as Perm[] },
  "todos:write": { label: "Add, change and tick off the key owner's to-dos", perms: ["announce.view"] as Perm[] },
  "events:read": { label: "The events calendar", perms: ["announce.view", "announce.send"] as Perm[] },
  "events:write": { label: "Add and cancel events", perms: ["announce.send"] as Perm[] },
  "events:rsvp": { label: "Answer whether the key owner will come to events", perms: ["announce.view", "announce.send"] as Perm[] },
  "notifications:read": { label: "The key owner's notifications", perms: [] as Perm[] },
  "notifications:write": { label: "Mark the key owner's notifications read", perms: [] as Perm[] },
  "admissions:read": { label: "Applications from new students", perms: ["admissions.manage"] as Perm[] },
  "admissions:write": { label: "Add applications and move them on", perms: ["admissions.manage"] as Perm[] },
  "assignments:read": { label: "Assignments and handed-in work", perms: ["learning.teach"] as Perm[] },
  "assignments:write": { label: "Set assignments and mark work", perms: ["learning.teach"] as Perm[] },
  "library:read": { label: "Library books and loans", perms: ["library.manage"] as Perm[] },
  "library:write": { label: "Add books, lend and take back copies, fines", perms: ["library.manage"] as Perm[] },
} as const;

export type ApiScope = keyof typeof API_SCOPES;
export const SCOPE_IDS = Object.keys(API_SCOPES) as ApiScope[];

/** Better Auth stores key permissions as { resource: [actions] }. */
export function toPermissions(scopes: ApiScope[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const sc of scopes) {
    const [res, act] = sc.split(":");
    (out[res] ??= []).push(act);
  }
  return out;
}

export function fromPermissions(p: Record<string, string[]> | null | undefined): ApiScope[] {
  if (!p) return [];
  return Object.entries(p).flatMap(([res, acts]) => acts.map((a) => `${res}:${a}`)).filter((x): x is ApiScope => x in API_SCOPES);
}
