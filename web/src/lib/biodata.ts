import "server-only";
import { schema as s } from "@/db";
import type { Perm } from "./rbac";
import { openBio, openHealth } from "./pii";
import type { BioAccess, Store } from "./biodata-fields";

type Student = typeof s.students.$inferSelect;

export const bioAccess = (perms: Set<Perm>): BioAccess => ({ private: perms.has("students.private"), health: perms.has("students.health") || perms.has("students.private") });

/** A student's biodata, opened. Stores the person can't see come back empty, so nothing private leaves the server by mistake. */
export function loadBio(st: Student, a: BioAccess): Record<Store, Record<string, string>> {
  return {
    profile: { ...(st.profile ?? {}) },
    private: a.private ? openBio(st.private) : {},
    health: a.health ? openHealth(st.health) : {},
    history: { ...(st.academicHistory ?? {}) },
  };
}
