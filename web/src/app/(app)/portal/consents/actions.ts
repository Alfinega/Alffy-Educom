"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { requirePerm } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { consentChange, CONSENT_LABEL, type ConsentField } from "@/lib/consent-rules";
import { DEFAULT_REQUEST_DAYS, dueOn } from "@/lib/privacy-rules";
import { todayUG } from "@/lib/queries";
import { notifyMany, schoolPeople } from "@/lib/notify-events";

const input = z.object({
  studentId: z.uuid(),
  field: z.enum(["enrolment", "dataPrivacy", "media", "crossBorderStorage"]),
  value: z.enum(["yes", "no"]),
});

/** A parent or guardian gives or withdraws a consent for their own child (C-EDU-029). */
export async function changeConsent(fd: FormData) {
  const ctx = await requirePerm("portal");
  const v = input.safeParse(Object.fromEntries(fd));
  if (!v.success) return;
  const { studentId, field } = v.data;
  const value = v.data.value === "yes";
  // Only a guardian linked to this child, at this school.
  const link = await db.select({ st: s.students, g: s.guardians }).from(s.studentGuardians)
    .innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId))
    .innerJoin(s.students, eq(s.students.id, s.studentGuardians.studentId))
    .where(and(eq(s.studentGuardians.studentId, studentId), eq(s.guardians.userId, ctx.user.id), eq(s.students.schoolId, ctx.school.id))).limit(1);
  if (!link.length) return;
  const st = link[0].st;
  if (!st.consents || st.consents[field as ConsentField] === value) return;
  const how = consentChange(field, value);
  if (how === "office") return;

  let requestId: string | null = null;
  if (how === "set") {
    await db.update(s.students).set({ consents: { ...st.consents, [field]: value } }).where(eq(s.students.id, st.id));
  } else {
    const received = todayUG();
    const days = ctx.school.settings.privacy?.requestDays ?? DEFAULT_REQUEST_DAYS;
    const [r] = await db.insert(s.dataRequests).values({
      schoolId: ctx.school.id, requesterName: ctx.user.name, requesterContact: ctx.user.email, relation: "parent",
      aboutName: `${st.firstName} ${st.lastName} (${st.studentNo})`, kind: "objection",
      details: `Withdrew consent from the parent portal: ${CONSENT_LABEL[field]}.`, receivedOn: received, dueOn: dueOn(received, days),
    }).returning();
    requestId = r.id;
  }
  await db.insert(s.consentChanges).values({ schoolId: ctx.school.id, studentId: st.id, field, value, outcome: how, requestId, changedBy: ctx.user.id, changedByName: ctx.user.name });
  await audit(ctx, value ? "consent.give" : "consent.withdraw", "student", st.id, { field, outcome: how });
  const admins = await schoolPeople(ctx.school.id, ["institution_admin"]);
  await notifyMany(admins, {
    kind: "school",
    title: how === "request" ? `Consent request: ${st.firstName} ${st.lastName}` : `Consent ${value ? "given" : "withdrawn"}: ${st.firstName} ${st.lastName}`,
    body: `${CONSENT_LABEL[field]}${how === "request" ? ". Recorded as a data protection request to answer." : ""}`,
    href: how === "request" ? "/privacy" : `/students/${st.id}?tab=compliance`,
  }, { except: ctx.user.id });
  revalidatePath("/portal/consents");
}
