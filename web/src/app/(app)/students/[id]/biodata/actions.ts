"use server";
import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { requirePerm } from "@/lib/auth";
import { HEALTH_NO, mayKeepHealth } from "@/lib/consent-rules";
import { UserError } from "@/lib/errors";
import { visibleStreamIds } from "@/lib/queries";
import { idParam } from "@/lib/ids";
import { applyBio } from "@/lib/biodata-fields";
import { bioAccess, loadBio } from "@/lib/biodata";
import { openBio, openHealth, openId, sealBio, sealHealth, sealId } from "@/lib/pii";
import type { FormState } from "@/components/action-form";

const text = (max: number, label: string) => z.string().trim().max(max, `${label}: keep it under ${max} characters`);
const core = z.object({
  firstName: text(80, "First name").min(1, "First name is required"),
  lastName: text(80, "Last name").min(1, "Last name is required"),
  otherNames: text(80, "Other names"),
  gender: z.enum(["female", "male"]),
  dateOfBirth: z.iso.date("Date of birth is required"),
  nationality: text(60, "Nationality").min(1, "Nationality is required"),
  phone: text(30, "Phone"),
  studentType: z.enum(["day", "boarding"]),
  house: text(60, "House"),
  previousSchool: text(120, "Previous school"),
  transferReason: text(300, "Reason for transfer"),
  admissionNo: text(40, "Admission number").min(1, "Admission number is required"),
  joinedOn: z.union([z.iso.date(), z.literal("")]),
  entryClass: text(40, "Class joined in"),
});

/** Saves a student's biodata (C-EDU-052). Private and medical fields change only for people who may see them. Logs which fields changed, not their values. */
export async function saveBiodata(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("students.manage");
    const id = idParam(String(fd.get("id") ?? ""));
    const st = await db.query.students.findFirst({ where: and(eq(s.students.id, id), eq(s.students.schoolId, ctx.school.id)) });
    if (!st) throw new UserError("Student not found.");
    const visible = await visibleStreamIds(ctx);
    if (visible) {
      const mine = await db.select({ streamId: s.enrolments.streamId }).from(s.enrolments).where(eq(s.enrolments.studentId, id));
      if (!mine.some((m) => visible.includes(m.streamId))) throw new UserError("Student not found.");
    }
    const raw = Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
    const c = core.parse(raw);
    const a = bioAccess(ctx.perms);
    const current = loadBio(st, a);
    const { next, changed, errors } = applyBio(current, raw, a);
    if (errors.length) throw new UserError(errors[0]);
    // After a parent's no, health details can be cleared but not added or changed (C-EDU-133).
    if (!mayKeepHealth(st.consents) && changed.some((k) => next.health[k])) throw new UserError(HEALTH_NO);
    if (c.admissionNo !== st.admissionNo) {
      const clash = await db.query.students.findFirst({ where: and(eq(s.students.schoolId, ctx.school.id), eq(s.students.admissionNo, c.admissionNo), ne(s.students.id, id)) });
      if (clash) throw new UserError(`Admission number ${c.admissionNo} is already on ${clash.firstName} ${clash.lastName}.`);
    }
    const coreBefore: Record<string, unknown> = { firstName: st.firstName, lastName: st.lastName, otherNames: st.otherNames ?? "", gender: st.gender, dateOfBirth: st.dateOfBirth, nationality: st.nationality,
      phone: st.phone ?? "", studentType: st.studentType, house: st.house ?? "", previousSchool: st.previousSchool ?? "", transferReason: st.transferReason ?? "", admissionNo: st.admissionNo, joinedOn: st.joinedOn ?? "", entryClass: st.entryClass ?? "" };
    const coreChanged = Object.keys(c).filter((k) => String(coreBefore[k] ?? "") !== String(c[k as keyof typeof c] ?? ""));
    // The national ID number is private biodata: only people who may see it can change it.
    let nidChanged = false;
    const set: Partial<typeof s.students.$inferInsert> = {
      ...c, otherNames: c.otherNames || null, phone: c.phone || null, house: c.house || null, previousSchool: c.previousSchool || null, transferReason: c.transferReason || null,
      joinedOn: c.joinedOn || null, entryClass: c.entryClass || null,
      profile: next.profile, academicHistory: next.history,
    };
    if (a.private) {
      const nid = String(raw.nationalId ?? "").trim().slice(0, 40);
      if (nid !== (openId(st.nationalId) ?? "")) { set.nationalId = sealId(nid); nidChanged = true; }
      if (changed.some((k) => k in next.private || k in openBio(st.private))) set.private = sealBio(next.private);
    }
    if (a.health && changed.some((k) => k in next.health || k in openHealth(st.health))) set.health = sealHealth(next.health);
    const all = [...coreChanged, ...changed, ...(nidChanged ? ["nationalId"] : [])];
    if (!all.length) return "Nothing changed.";
    await db.update(s.students).set(set).where(eq(s.students.id, id));
    await audit(ctx, "students.biodata_updated", "student", id, { fields: all });
    revalidatePath(`/students/${id}`);
    return all.length === 1 ? "Saved 1 change." : `Saved ${all.length} changes.`;
  });
}
