import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";

/** Staff members of a school (admins, HODs, staff) with their name and any HR profile. */
export async function staffOf(schoolId: string) {
  return db.select({ id: s.memberships.id, userId: s.users.id, name: s.users.name, email: s.users.email, phone: s.users.phone, role: s.memberships.role, department: s.memberships.department, profile: s.staffProfiles })
    .from(s.memberships).innerJoin(s.users, eq(s.users.id, s.memberships.userId))
    .leftJoin(s.staffProfiles, eq(s.staffProfiles.membershipId, s.memberships.id))
    .where(and(eq(s.memberships.schoolId, schoolId), inArray(s.memberships.role, ["institution_admin", "hod", "staff"])))
    .orderBy(s.users.name);
}

/** Students of a school for pickers. */
export async function studentOptions(schoolId: string, status: ("active" | "graduated")[] = ["active"]) {
  const rows = await db.select({ id: s.students.id, firstName: s.students.firstName, lastName: s.students.lastName, studentNo: s.students.studentNo, gender: s.students.gender, studentType: s.students.studentType })
    .from(s.students).where(and(eq(s.students.schoolId, schoolId), inArray(s.students.status, status))).orderBy(s.students.lastName);
  return rows.map((r) => ({ ...r, label: `${r.lastName}, ${r.firstName} (${r.studentNo})` }));
}
