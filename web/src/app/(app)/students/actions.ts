"use server";
import { assertWithinPlan } from "@/lib/billing";
import { sealId } from "@/lib/pii";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, count, eq, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { enrolmentSchema } from "@/lib/validation";
import { activeYear } from "@/lib/queries";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";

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
  const status = String(fd.get("status"));
  const id = String(fd.get("id"));
  if (!["active", "suspended", "withdrawn"].includes(status)) return;
  await db.update(s.students).set({ status: status as "active" }).where(and(eq(s.students.id, id), eq(s.students.schoolId, ctx.school.id)));
  await audit(ctx, "students.status", "student", id, { status });
  revalidatePath(`/students/${id}`);
}

function clean(o: Record<string, string | undefined>) {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v)) as Record<string, string>;
}
