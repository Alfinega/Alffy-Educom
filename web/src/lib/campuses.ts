import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { UserError } from "./errors";
import { campusLimit, pickCampus } from "./campus-rules";

/** Reads an optional campus id from a form and checks it belongs to the school. Blank means every campus (null). */
export async function ownCampusId(schoolId: string, value: FormDataEntryValue | null): Promise<string | null> {
  const id = typeof value === "string" ? value.trim() : "";
  if (!id) return null;
  const row = await db.query.campuses.findFirst({ where: and(eq(s.campuses.id, id), eq(s.campuses.schoolId, schoolId)) });
  if (!row) throw new UserError("That campus isn't part of this school.");
  return row.id;
}

/** The school's main campus, created on first use for schools set up before multi-campus. */
export async function mainCampus(schoolId: string) {
  const found = await db.query.campuses.findFirst({ where: and(eq(s.campuses.schoolId, schoolId), eq(s.campuses.isMain, true)) });
  if (found) return found;
  const school = await db.query.schools.findFirst({ where: eq(s.schools.id, schoolId) });
  const [row] = await db.insert(s.campuses).values({ schoolId, name: "Main campus", code: "MAIN", address: school?.address ?? null, phone: school?.phone ?? null, isMain: true })
    .onConflictDoNothing().returning();
  return row ?? (await db.query.campuses.findFirst({ where: and(eq(s.campuses.schoolId, schoolId), eq(s.campuses.isMain, true)) }))!;
}

/** Campus for a new record from a form: checks it belongs to the school and is within the person's own campuses. */
export async function campusForRecord(ctx: { school: { id: string }; memberships: { role: string; campusId: string | null }[]; user: { systemRole: string | null } },
  value: FormDataEntryValue | null): Promise<string | null> {
  const chosen = await ownCampusId(ctx.school.id, value);
  const r = pickCampus(chosen, campusLimit(ctx.memberships, ctx.user.systemRole));
  if ("error" in r) throw new UserError(r.error);
  return r.campusId;
}
