import "server-only";
import { and, count, eq, sql } from "drizzle-orm";
import { schema as s, type Tx } from "@/db";
import { assertWithinPlan } from "./billing";
import { sealHealth, sealId } from "./pii";
import { ensureStudentLogin } from "./student-logins";
import { audit } from "./audit";
import { mayKeepHealth } from "./consent-rules";
import { logSchoolAnswers } from "./consents";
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
  const { studentNo, admissionNo } = await freeNumbers(tx, ctx.school.id, year.name, n + 1, v.admission.admissionNo);
  const now = new Date().toISOString();
  const health = clean({ bloodGroup: v.health.bloodGroup, allergies: v.health.allergies, conditions: v.health.conditions, doctorContact: v.health.doctorContact,
      medicines: v.health.medicines, immunisations: v.health.immunisations, disability: v.health.disability, specialNeeds: v.health.specialNeeds, clinic: v.health.clinic });
  if (!mayKeepHealth(v.consent) && Object.keys(health).length) throw new UserError("The parent said no to keeping health details. Clear the health step first, or change that answer.");
  const [stu] = await tx.insert(s.students).values({
    schoolId: ctx.school.id,
    studentNo,
    admissionNo,
    joinedOn: v.admission.joinedOn || null,
    entryClass: v.admission.entryClass || null,
    ...v.basic,
    nationalId: sealId(v.basic.nationalId),
    studentType: v.admission.studentType,
    house: v.admission.house,
    previousSchool: v.admission.previousSchool,
    transferReason: v.admission.transferReason,
    health: sealHealth(health),
    academicHistory: clean({ lastClass: v.health.lastClass, lastAverage: v.health.lastAverage, pleIndex: v.health.pleIndex, pleYear: v.health.pleYear, pleAggregate: v.health.pleAggregate,
      pleDivision: v.health.pleDivision, uceIndex: v.health.uceIndex, uceYear: v.health.uceYear, uceResult: v.health.uceResult, combination: v.health.combination }),
    logistics: { ...v.logistics, boarding: v.admission.studentType === "boarding" ? "yes" : "no" },
    consents: { ...v.consent, givenAt: now },
    status: "consent_given",
  }).returning();
  await logSchoolAnswers(tx, ctx, stu.id, v.consent, v.consent.givenBy, auditMeta.via === "add_user" ? "add_user" : "enrolment");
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
  // Every student gets a login straight away (C-EDU-052).
  const school = await tx.query.schools.findFirst({ where: eq(s.schools.id, ctx.school.id), columns: { code: true } });
  const login = await ensureStudentLogin(tx, stu, school?.code ?? "school");
  await audit(ctx, "students.enrol", "student", stu.id, { studentNo: stu.studentNo, admissionNo: stu.admissionNo, ownAdmissionNo: !!v.admission.admissionNo, consentBy: v.consent.givenBy || null, login: login?.username ?? null, ...auditMeta }, tx);
  return Object.assign(stu, { login, userId: login?.userId ?? stu.userId });
}

/** The next student and admission numbers, or the school's own admission number when given (checked unique in this school). */
export async function freeNumbers(tx: Tx, schoolId: string, yearName: string, from: number, own?: string | null) {
  const taken = async (col: "studentNo" | "admissionNo", v: string) =>
    !!(await tx.query.students.findFirst({ where: and(eq(s.students.schoolId, schoolId), eq(s.students[col], v)), columns: { id: true } }));
  const mine = own?.trim();
  if (mine && await taken("admissionNo", mine)) throw new UserError(`Admission number ${mine} is already used by another student in this school.`);
  for (let i = from; i < from + 1000; i++) {
    const seq = String(i).padStart(4, "0");
    const studentNo = `STU-${yearName}-${seq}`, admissionNo = mine || `ADM/${yearName}/${seq}`;
    if (await taken("studentNo", studentNo) || (!mine && await taken("admissionNo", admissionNo))) continue;
    return { studentNo, admissionNo };
  }
  throw new UserError("Couldn't find a free student number. Contact EDUCOM support.");
}
