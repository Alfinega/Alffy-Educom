"use server";
import { assertWithinPlan } from "@/lib/billing";
import { sealId } from "@/lib/pii";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, count, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { enrolmentSchema } from "@/lib/validation";
import { activeYear, visibleStreamIds } from "@/lib/queries";
import { cleanIdentifier, indexMatchesCentre } from "@/lib/curriculum";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";
import { formId, readField, text, tryReadForm } from "@/lib/form";

export async function enrolStudent(_: FormState, fd: FormData): Promise<FormState> {
  let id = "";
  const res = await attempt(async () => {
    const ctx = await requirePerm("students.manage", "admissions.manage");
    const v = enrolmentSchema.parse(JSON.parse(String(fd.get("payload") ?? "{}")));
    const year = await activeYear(ctx.school.id);
    if (!year) throw new UserError("Set an active academic year in Settings first");

    id = await db.transaction(async (tx) => {
      const stream = await tx.query.streams.findFirst({ where: and(eq(s.streams.id, v.admission.streamId), eq(s.streams.schoolId, ctx.school.id)) });
      if (!stream) throw new UserError("Choose a class from this school");
      const [{ n: inStream }] = await tx.select({ n: count() }).from(s.enrolments)
        .where(and(eq(s.enrolments.streamId, stream.id), eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active")));
      if (inStream >= stream.capacity) throw new UserError(`That stream is full (${stream.capacity}). Pick another stream or raise its capacity.`);

      // Serialise number generation per school.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"enrol:" + ctx.school.id}))`);
      await assertWithinPlan(ctx.school.id, "students", 1, tx);
      const [{ n }] = await tx.select({ n: count() }).from(s.students).where(eq(s.students.schoolId, ctx.school.id));
      const seq = String(n + 1).padStart(4, "0");
      const now = new Date().toISOString();
      const [stu] = await tx.insert(s.students).values({
        schoolId: ctx.school.id,
        studentNo: `STU-${year.name}-${seq}`,
        admissionNo: `ADM/${year.name}/${seq}`,
        ...v.basic,
        nationalId: sealId(v.basic.nationalId),
        studentType: v.admission.studentType,
        house: v.admission.house,
        previousSchool: v.admission.previousSchool,
        transferReason: v.admission.transferReason,
        health: clean({ bloodGroup: v.health.bloodGroup, allergies: v.health.allergies, conditions: v.health.conditions, doctorContact: v.health.doctorContact }),
        academicHistory: clean({ lastClass: v.health.lastClass, lastAverage: v.health.lastAverage }),
        logistics: { ...v.logistics, boarding: v.admission.studentType === "boarding" ? "yes" : "no" },
        consents: { ...v.consent, givenAt: now },
        status: "consent_given",
      }).returning();
      for (const g of v.guardians) {
        const [row] = await tx.insert(s.guardians).values({ schoolId: ctx.school.id, name: g.name, relationship: g.relationship, occupation: g.occupation, phone: g.phone, email: g.email || null }).returning();
        await tx.insert(s.studentGuardians).values({ studentId: stu.id, guardianId: row.id, isPrimaryFeePayer: g.isPrimaryFeePayer });
      }
      await tx.insert(s.enrolments).values({ schoolId: ctx.school.id, studentId: stu.id, yearId: year.id, streamId: stream.id, admittedOn: v.admission.admittedOn });
      // DRAFT → CONSENT_GIVEN → ACTIVE: consent is captured above, the enrolment record activates the student.
      await tx.update(s.students).set({ status: "active" }).where(eq(s.students.id, stu.id));
      if (v.applicationId) {
        await tx.update(s.applications).set({ status: "enrolled", studentId: stu.id, updatedAt: new Date() })
          .where(and(eq(s.applications.id, v.applicationId), eq(s.applications.schoolId, ctx.school.id)));
      }
      await audit(ctx, "students.enrol", "student", stu.id, { studentNo: stu.studentNo, consentBy: v.consent.givenBy }, tx);
      return stu.id;
    });
  });
  if (res?.error) return res;
  revalidatePath("/students");
  redirect(`/students/${id}?enrolled=1`);
}

export async function setStudentStatus(fd: FormData) {
  const ctx = await requirePerm("students.manage");
  const f = tryReadForm(fd, { id: formId, status: z.enum(["active", "suspended", "withdrawn"]) });
  if (!f) return;
  const { id, status } = f;
  await db.update(s.students).set({ status }).where(and(eq(s.students.id, id), eq(s.students.schoolId, ctx.school.id)));
  await audit(ctx, "students.status", "student", id, { status });
  revalidatePath(`/students/${id}`);
}

function clean(o: Record<string, string | undefined>) {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v)) as Record<string, string>;
}

/** LIN and UNEB index number (curriculum step 1). Blank clears a number; each must be unique within the school. */
export async function setStudentIdentifiers(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("students.manage");
    const id = z.uuid().parse(fd.get("id"));
    let lin: string | null, unebIndexNo: string | null;
    try {
      lin = cleanIdentifier(readField(fd, "lin", text(60)), "LIN");
      unebIndexNo = cleanIdentifier(readField(fd, "unebIndexNo", text(60)), "UNEB index number");
    } catch (e) { throw new UserError((e as Error).message); }
    const st = await db.query.students.findFirst({ where: and(eq(s.students.id, id), eq(s.students.schoolId, ctx.school.id)) });
    if (!st) throw new UserError("Student not found.");
    const visible = await visibleStreamIds(ctx);
    if (visible) {
      const mine = await db.select({ streamId: s.enrolments.streamId }).from(s.enrolments).where(eq(s.enrolments.studentId, id));
      if (!mine.some((m) => visible.includes(m.streamId))) throw new UserError("Student not found.");
    }
    const clash = async (col: typeof s.students.lin | typeof s.students.unebIndexNo, v: string | null) =>
      v ? db.query.students.findFirst({ where: and(eq(s.students.schoolId, ctx.school.id), eq(col, v), ne(s.students.id, id)) }) : null;
    const [a, b] = await Promise.all([clash(s.students.lin, lin), clash(s.students.unebIndexNo, unebIndexNo)]);
    if (a) throw new UserError(`LIN ${lin} is already on ${a.firstName} ${a.lastName}.`);
    if (b) throw new UserError(`Index number ${unebIndexNo} is already on ${b.firstName} ${b.lastName}.`);
    await db.update(s.students).set({ lin, unebIndexNo }).where(eq(s.students.id, id));
    await audit(ctx, "students.identifiers", "student", id, { lin, unebIndexNo, before: { lin: st.lin, unebIndexNo: st.unebIndexNo } });
    revalidatePath(`/students/${id}`);
    // UNEB index numbers normally start with the centre number; warn, don't refuse (the format isn't confirmed).
    const centres = [
      (await db.query.schools.findFirst({ where: eq(s.schools.id, ctx.school.id), columns: { unebCentreNo: true } }))?.unebCentreNo ?? null,
      ...(await db.select({ c: s.campuses.unebCentreNo }).from(s.campuses).where(eq(s.campuses.schoolId, ctx.school.id))).map((r) => r.c),
    ].filter((c): c is string => !!c);
    if (unebIndexNo && centres.length && !centres.some((c) => indexMatchesCentre(unebIndexNo, c))) {
      return `Numbers saved. Check the index number: it doesn't start with the centre number (${centres.join(" or ")}).`;
    }
    return "Numbers saved.";
  });
}
