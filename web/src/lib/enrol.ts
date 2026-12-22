import "server-only";
import { and, count, eq, sql } from "drizzle-orm";
import { schema as s, type Tx } from "@/db";
import { assertWithinPlan } from "./billing";
import { sealHealth, sealId } from "./pii";
import { audit } from "./audit";
import { UserError } from "./errors";
import type { EnrolmentInput } from "./validation";

type EnrolCtx = { user: { id: string }; school: { id: string }; impersonation?: { id: string; by: { id: string } } | null };

function clean(o: Record<string, string | undefined>) {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v)) as Record<string, string>;
}

/**
 * Enrols one student inside a transaction: checks the class and its capacity, the school's plan limit, numbers the
 * student, saves guardians and consent, enrols them in the active year and writes the audit row.
 * Shared by the enrolment wizard (students/actions.ts) and Add user (C-EDU-027).
 */
export async function enrolInTx(tx: Tx, ctx: EnrolCtx, v: EnrolmentInput, year: { id: string; name: string }, auditMeta: Record<string, unknown> = {}) {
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
    health: sealHealth(clean({ bloodGroup: v.health.bloodGroup, allergies: v.health.allergies, conditions: v.health.conditions, doctorContact: v.health.doctorContact })),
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
  await audit(ctx, "students.enrol", "student", stu.id, { studentNo: stu.studentNo, consentBy: v.consent.givenBy, ...auditMeta }, tx);
  return stu;
}
