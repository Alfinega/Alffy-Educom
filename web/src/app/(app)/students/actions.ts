"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { enrolmentSchema, studentIdentifiersSchema } from "@/lib/validation";
import { activeYear, visibleStreamIds } from "@/lib/queries";
import { indexMatchesCentre } from "@/lib/curriculum";
import { getT } from "@/lib/i18n";
import { answersFrom } from "@/lib/consent-rules";
import { recordConsents } from "@/lib/consents";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";
import { formId, tryReadForm } from "@/lib/form";
import { enrolInTx } from "@/lib/enrol";
import { z } from "zod";
import { emit } from "@/lib/webhooks";

export async function enrolStudent(_: FormState, fd: FormData): Promise<FormState> {
  let id = "";
  const res = await attempt(async () => {
    const ctx = await requirePerm("students.manage", "admissions.manage");
    const v = enrolmentSchema.parse(JSON.parse(String(fd.get("payload") ?? "{}")));
    const year = await activeYear(ctx.school.id);
    if (!year) throw new UserError("Set an active academic year in Settings first");

    id = await db.transaction(async (tx) => (await enrolInTx(tx, ctx, v, year)).id);
    await emit(ctx.school.id, "student.enrolled", { studentId: id, via: "enrolment" });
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


/** LIN and UNEB index number (curriculum step 1). Blank clears a number; each must be unique within the school. */
export async function setStudentIdentifiers(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("students.manage");
    const { id, lin, unebIndexNo } = studentIdentifiersSchema.parse(Object.fromEntries(fd));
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

/** Staff write down what a parent answered on paper or in person (C-EDU-133). It stays "not yet confirmed" until the parent answers in their portal. */
export async function recordConsentAnswers(_: FormState, fd: FormData): Promise<FormState> {
  const { t } = await getT();
  return attempt(async () => {
    const ctx = await requirePerm("students.manage", "admissions.manage");
    const o = Object.fromEntries(fd), id = z.uuid().parse(o.id);
    await recordConsents(ctx, id, { answers: answersFrom(o), givenBy: String(o.consentBy ?? "") });
    revalidatePath(`/students/${id}`);
    revalidatePath("/students/consents");
    return t("Saved. The parent can confirm these in their portal.");
  });
}
