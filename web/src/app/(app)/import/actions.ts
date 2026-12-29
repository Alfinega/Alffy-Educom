"use server";
import { assertWithinPlan } from "@/lib/billing";
import { revalidatePath } from "next/cache";
import { and, count, eq, inArray, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { audit } from "@/lib/audit";
import { Forbidden, requirePerm } from "@/lib/auth";
import { tempPassword } from "@/lib/authority";
import { UserError } from "@/lib/errors";
import { checkApplications, checkStaff, checkStudents, missingAnswers, rowAnswers, type RowError } from "@/lib/importer";
import { under13Problem } from "@/lib/consent-rules";
import { getT } from "@/lib/i18n";
import { fill, tMessage } from "@/lib/i18n-dict";
import { logSchoolAnswers } from "@/lib/consents";
import { sealBio, sealHealth, sealId } from "@/lib/pii";
import { freeNumbers } from "@/lib/enrol";
import { ensureStudentLogin } from "@/lib/student-logins";
import { createUserWithPassword } from "@/lib/credentials";
import { activeYear, streamsOf, todayUG } from "@/lib/queries";
import { z } from "zod";
import { emit } from "@/lib/webhooks";

export type ImportState = {
  error?: string;
  ok?: string;
  preview?: { kind: "students" | "staff" | "applications"; count: number; sample: string[][]; errors: RowError[]; missing?: ReturnType<typeof missingAnswers>; under13?: number };
  created?: { name: string; email: string; password: string | null }[];
} | null;

async function streamMap(schoolId: string) {
  const st = await streamsOf(schoolId);
  return new Map(st.map((x) => [`${x.level} ${x.name}`.toLowerCase().replace(/\s+/g, " "), x.id]));
}

async function run(fn: () => Promise<ImportState>): Promise<ImportState> {
  try { return await fn(); } catch (e) {
    if (e instanceof UserError || e instanceof Forbidden) return { error: e.message };
    console.error(e);
    return { error: "Something went wrong. Nothing was imported." };
  }
}

export async function importCsv(_: ImportState, fd: FormData): Promise<ImportState> {
  return run(async () => {
    const ctx = await requirePerm("import.run");
    const form = z.object({
      kind: z.enum(["students", "staff", "applications"]).catch("students"),
      csv: z.preprocess((v) => v ?? "", z.string("Paste the rows as text.").max(2_000_000, "That file is too big (2 MB max). Split it.").refine((v) => v.trim() !== "", "Choose a CSV file or paste the rows first.")),
      step: z.enum(["preview", "import"]).catch("preview"),
    }).safeParse({ kind: fd.get("kind") ?? undefined, csv: fd.get("csv") ?? undefined, step: fd.get("step") ?? undefined });
    if (!form.success) throw new UserError(form.error.issues[0]?.message ?? "Check the form.");
    const { kind, csv: text } = form.data;
    const commit = form.data.step === "import";

    if (kind === "students") {
      const { t } = await getT();
      const { rows, errors: found } = checkStudents(text, await streamMap(ctx.school.id));
      const errors = found.map((e) => ({ ...e, message: tMessage(t, e.message) }));
      const preview = { kind: "students" as const, count: rows.length, errors, sample: rows.slice(0, 8).map((r) => [String(r.line), `${r.first_name} ${r.last_name}`, r.gender, r.date_of_birth, r.class, r.guardian_name, r.guardian_phone]), missing: missingAnswers(rows), under13: rows.filter((r) => under13Problem(r.date_of_birth, { dataPrivacy: r.consent_privacy }, todayUG())).length };
      if (!commit || errors.length) return { preview, ...(commit ? { error: "Fix the rows with problems first. Nothing was imported." } : {}) };
      const year = await activeYear(ctx.school.id);
      if (!year) return { preview, error: "Set an active academic year in Settings first." };
      const enrolled: string[] = [];
      const n = await db.transaction(async (tx) => {
        // Capacity per class, counting this file.
        const ids = [...new Set(rows.map((r) => r.streamId))];
        const now = await tx.select({ id: s.enrolments.streamId, n: count() }).from(s.enrolments).where(and(inArray(s.enrolments.streamId, ids), eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active"))).groupBy(s.enrolments.streamId);
        const caps = await tx.select().from(s.streams).where(inArray(s.streams.id, ids));
        for (const st of caps) {
          const total = (now.find((x) => x.id === st.id)?.n ?? 0) + rows.filter((r) => r.streamId === st.id).length;
          if (total > st.capacity) throw new UserError(`A class would have ${total} students but its capacity is ${st.capacity}. Raise the capacity or split the class.`);
        }
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"enrol:" + ctx.school.id}))`);
        await assertWithinPlan(ctx.school.id, "students", rows.length, tx);
        const [{ n: existing }] = await tx.select({ n: count() }).from(s.students).where(eq(s.students.schoolId, ctx.school.id));
        const guardians = new Map<string, string>();
        const known = await tx.select({ id: s.guardians.id, phone: s.guardians.phone }).from(s.guardians).where(and(eq(s.guardians.schoolId, ctx.school.id), inArray(s.guardians.phone, [...new Set(rows.map((r) => r.guardian_phone))])));
        known.forEach((g) => guardians.set(g.phone, g.id));
        const givenAt = new Date().toISOString();
        // Students who were here before EDUCOM keep their admission numbers (C-EDU-052); none may already be in use.
        const own = rows.map((r) => r.admission_no).filter((x): x is string => !!x);
        if (own.length) {
          const used = await tx.select({ a: s.students.admissionNo }).from(s.students).where(and(eq(s.students.schoolId, ctx.school.id), inArray(s.students.admissionNo, own)));
          if (used.length) throw new UserError(`Admission number${used.length > 1 ? "s" : ""} already used in this school: ${used.slice(0, 5).map((u) => u.a).join(", ")}${used.length > 5 ? "…" : ""}`);
        }
        const school = await tx.query.schools.findFirst({ where: eq(s.schools.id, ctx.school.id), columns: { code: true } });
        const canPrivate = ctx.perms.has("students.private");
        let logins = 0, privateSkipped = 0, next = existing + 1;
        for (const r of rows) {
          const clean = (o: Record<string, string | undefined>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v)) as Record<string, string>;
          const nums = await freeNumbers(tx, ctx.school.id, year.name, next, r.admission_no);
          next = Number(nums.studentNo.split("-").pop()) + 1;
          if (!canPrivate && Object.keys(r.bio.private).length) privateSkipped++;
          const [stu] = await tx.insert(s.students).values({
            schoolId: ctx.school.id, studentNo: nums.studentNo, admissionNo: nums.admissionNo, joinedOn: r.joined_on ?? null, entryClass: r.entry_class ?? null,
            profile: r.bio.profile, private: canPrivate ? sealBio(r.bio.private) : {},
            firstName: r.first_name, lastName: r.last_name, otherNames: r.other_names || null, gender: r.gender, dateOfBirth: r.date_of_birth,
            nationality: r.nationality, studentType: r.student_type, house: r.house || null, status: "active",
            // Every other enrolment field from the full template (C-EDU-035); medical and ID numbers sealed as on the form.
            nationalId: sealId(r.national_id), phone: r.phone ?? null, lin: r.lin ?? null, previousSchool: r.previous_school ?? null, transferReason: r.transfer_reason ?? null,
            health: sealHealth({ ...r.bio.health, ...clean({ bloodGroup: r.blood_group, allergies: r.allergies, conditions: r.medical_conditions, doctorContact: r.doctor_contact }) }),
            academicHistory: { ...r.bio.history, ...clean({ lastClass: r.last_class, lastAverage: r.last_average }) },
            logistics: { boarding: r.student_type === "boarding" ? "yes" : "no", transport: r.transport, feePlan: r.fee_plan, scholarshipPct: r.scholarship_pct, paymentFrequency: r.payment_frequency },
            // Only what the file says. A blank stays unanswered; nothing is assumed (C-EDU-133).
            consents: { ...rowAnswers(r), givenBy: r.consent_given_by ?? "", givenAt },
          }).returning();
          await logSchoolAnswers(tx, ctx, stu.id, rowAnswers(r), r.consent_given_by ?? r.guardian_name, "import");
          let gid = guardians.get(r.guardian_phone);
          if (!gid) {
            [{ id: gid }] = await tx.insert(s.guardians).values({ schoolId: ctx.school.id, name: r.guardian_name, relationship: r.guardian_relationship, occupation: r.guardian_occupation ?? null, phone: r.guardian_phone, email: r.guardian_email || null }).returning({ id: s.guardians.id });
            guardians.set(r.guardian_phone, gid);
          }
          await tx.insert(s.studentGuardians).values({ studentId: stu.id, guardianId: gid, isPrimaryFeePayer: true });
          if (r.guardian2_name && r.guardian2_phone && r.guardian2_phone !== r.guardian_phone) {
            let g2 = guardians.get(r.guardian2_phone);
            if (!g2) {
              [{ id: g2 }] = await tx.insert(s.guardians).values({ schoolId: ctx.school.id, name: r.guardian2_name, relationship: r.guardian2_relationship ?? "Guardian", occupation: r.guardian2_occupation ?? null, phone: r.guardian2_phone, email: r.guardian2_email || null }).returning({ id: s.guardians.id });
              guardians.set(r.guardian2_phone, g2);
            }
            await tx.insert(s.studentGuardians).values({ studentId: stu.id, guardianId: g2, isPrimaryFeePayer: false }).onConflictDoNothing();
          }
          await tx.insert(s.enrolments).values({ schoolId: ctx.school.id, studentId: stu.id, yearId: year.id, streamId: r.streamId, admittedOn: r.admitted_on ?? givenAt.slice(0, 10) });
          if (await ensureStudentLogin(tx, stu, school?.code ?? "school")) logins++;
          enrolled.push(stu.id);
        }
        await tx.insert(s.importRuns).values({ schoolId: ctx.school.id, kind, rows: rows.length, by: ctx.user.id });
        await audit(ctx, "import.students", "school", ctx.school.id, { rows: rows.length, logins, ownAdmissionNos: own.length }, tx);
        return { n: rows.length, logins, privateSkipped };
      });
      for (const id of enrolled) await emit(ctx.school.id, "student.enrolled", { studentId: id, via: "import" });
      revalidatePath("/students");
      return { ok: `${fill(t("Imported %s students, each with a login (print their usernames and starting passwords from Students, then Student logins)."), n.n)} ${preview.missing.length ? t("Some consent answers weren't in the file: see Students, then Consents, for who to ask.") : t("Every consent question was answered; parents can confirm in their portal.")}${n.privateSkipped ? ` Private biodata in ${n.privateSkipped} rows wasn't saved, because your role can't see private biodata.` : ""}` };
    }

    if (kind === "applications") {
      // Admissions from a spreadsheet (C-EDU-035): needs the admissions permission as well as import.
      if (!ctx.perms.has("admissions.manage")) throw new Forbidden("Importing applications needs the admissions permission.");
      const levels = await db.select({ id: s.levels.id, name: s.levels.name }).from(s.levels).where(eq(s.levels.schoolId, ctx.school.id));
      const { rows, errors } = checkApplications(text, new Map(levels.map((l) => [l.name.toLowerCase().replace(/\s+/g, " "), l.id])));
      const preview = { kind: "applications" as const, count: rows.length, errors, sample: rows.slice(0, 8).map((r) => [String(r.line), `${r.first_name} ${r.last_name}`, r.gender, r.date_of_birth, r.class_applied, r.guardian_name, r.guardian_phone]) };
      if (!commit || errors.length) return { preview, ...(commit ? { error: "Fix the rows with problems first. Nothing was imported." } : {}) };
      const n = await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"applications:" + ctx.school.id}))`);
        const [{ n: existing }] = await tx.select({ n: count() }).from(s.applications).where(eq(s.applications.schoolId, ctx.school.id));
        const yr = new Date().getFullYear() + 1;
        for (const [i, r] of rows.entries()) {
          const docs = { birthCertificate: r.birth_certificate, reportCard: r.report_card, photo: r.photo };
          await tx.insert(s.applications).values({
            schoolId: ctx.school.id, ref: `APP-${yr}-${String(existing + i + 1).padStart(4, "0")}`, applicantName: `${r.first_name} ${r.last_name}`,
            levelId: r.levelId, status: Object.values(docs).every(Boolean) ? "applied" : "docs_missing",
            data: {
              student: { firstName: r.first_name, lastName: r.last_name, gender: r.gender, dateOfBirth: r.date_of_birth, nationality: r.nationality },
              academic: { levelId: r.levelId, previousSchool: r.previous_school ?? "", lastResults: r.last_results ?? "" },
              guardian: { name: r.guardian_name, relationship: r.guardian_relationship, phone: r.guardian_phone, email: r.guardian_email ?? "" },
              documents: Object.fromEntries(Object.entries(docs).map(([k, v]) => [k, String(v)])),
              notes: { notes: r.notes ?? "" },
            },
          });
        }
        await tx.insert(s.importRuns).values({ schoolId: ctx.school.id, kind, rows: rows.length, by: ctx.user.id });
        await audit(ctx, "import.applications", "school", ctx.school.id, { rows: rows.length }, tx);
        return rows.length;
      });
      revalidatePath("/admissions");
      return { ok: `Imported ${n} applications. They are on the Admissions page; those missing documents are marked so.` };
    }

    const { rows, errors } = checkStaff(text);
    if (!commit || errors.length) return { preview: { kind, count: rows.length, errors, sample: rows.slice(0, 8).map((r) => [String(r.line), r.name, r.email, r.role, r.department ?? ""]) }, ...(commit ? { error: "Fix the rows with problems first. Nothing was imported." } : {}) };
    const created = await db.transaction(async (tx) => {
      const newStaff = new Set(rows.map((r) => r.email));
      const already = newStaff.size ? await tx.select({ email: s.users.email }).from(s.memberships).innerJoin(s.users, eq(s.users.id, s.memberships.userId))
        .where(and(eq(s.memberships.schoolId, ctx.school.id), inArray(s.users.email, [...newStaff]), inArray(s.memberships.role, ["institution_admin", "hod", "staff"]))) : [];
      already.forEach((x) => newStaff.delete(x.email));
      await assertWithinPlan(ctx.school.id, "staff", newStaff.size, tx);
      const out: { name: string; email: string; password: string | null }[] = [];
      for (const r of rows) {
        let u = await tx.query.users.findFirst({ where: eq(s.users.email, r.email) });
        let pw: string | null = null;
        if (!u) {
          pw = tempPassword();
          u = await createUserWithPassword({ email: r.email, name: r.name, phone: r.phone || null }, pw, tx);
        }
        const has = await tx.query.memberships.findFirst({ where: and(eq(s.memberships.userId, u.id), eq(s.memberships.schoolId, ctx.school.id), eq(s.memberships.role, r.role)) });
        if (!has) await tx.insert(s.memberships).values({ userId: u.id, schoolId: ctx.school.id, role: r.role, department: r.department || null });
        out.push({ name: r.name, email: r.email, password: pw });
      }
      await tx.insert(s.importRuns).values({ schoolId: ctx.school.id, kind, rows: rows.length, by: ctx.user.id });
      await audit(ctx, "import.staff", "school", ctx.school.id, { rows: rows.length }, tx);
      return out;
    });
    revalidatePath("/users");
    return { ok: `Imported ${created.length} staff. Copy the temporary passwords now: they are shown only once.`, created };
  });
}
