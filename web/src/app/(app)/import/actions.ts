"use server";
import { assertWithinPlan } from "@/lib/billing";
import { revalidatePath } from "next/cache";
import { and, count, eq, inArray, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { audit } from "@/lib/audit";
import { Forbidden, requirePerm } from "@/lib/auth";
import { tempPassword } from "@/lib/authority";
import { UserError } from "@/lib/errors";
import { checkStaff, checkStudents, type RowError } from "@/lib/importer";
import { createUserWithPassword } from "@/lib/credentials";
import { activeYear, streamsOf } from "@/lib/queries";
import { flag } from "@/lib/form";
import { z } from "zod";

export type ImportState = {
  error?: string;
  ok?: string;
  preview?: { kind: "students" | "staff"; count: number; sample: string[][]; errors: RowError[] };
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
      kind: z.enum(["students", "staff"]).catch("students"),
      csv: z.preprocess((v) => v ?? "", z.string("Paste the rows as text.").max(2_000_000, "That file is too big (2 MB max). Split it.").refine((v) => v.trim() !== "", "Choose a CSV file or paste the rows first.")),
      step: z.enum(["preview", "import"]).catch("preview"),
      consent: flag,
    }).safeParse({ kind: fd.get("kind") ?? undefined, csv: fd.get("csv") ?? undefined, step: fd.get("step") ?? undefined, consent: fd.get("consent") ?? undefined });
    if (!form.success) throw new UserError(form.error.issues[0]?.message ?? "Check the form.");
    const { kind, csv: text } = form.data;
    const commit = form.data.step === "import";

    if (kind === "students") {
      const { rows, errors } = checkStudents(text, await streamMap(ctx.school.id));
      const preview = { kind: "students" as const, count: rows.length, errors, sample: rows.slice(0, 8).map((r) => [String(r.line), `${r.first_name} ${r.last_name}`, r.gender, r.date_of_birth, r.class, r.guardian_name, r.guardian_phone]) };
      if (!commit || errors.length) return { preview, ...(commit ? { error: "Fix the rows with problems first. Nothing was imported." } : {}) };
      // Keep the preview on screen for problems the user can fix without re-checking the file.
      if (!form.data.consent) return { preview, error: "Confirm the school holds signed enrolment and data-privacy consent for every student." };
      const year = await activeYear(ctx.school.id);
      if (!year) return { preview, error: "Set an active academic year in Settings first." };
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
        for (const [i, r] of rows.entries()) {
          const seq = String(existing + i + 1).padStart(4, "0");
          const [stu] = await tx.insert(s.students).values({
            schoolId: ctx.school.id, studentNo: `STU-${year.name}-${seq}`, admissionNo: `ADM/${year.name}/${seq}`,
            firstName: r.first_name, lastName: r.last_name, otherNames: r.other_names || null, gender: r.gender, dateOfBirth: r.date_of_birth,
            nationality: r.nationality, studentType: r.student_type, house: r.house || null, status: "active",
            logistics: { boarding: r.student_type === "boarding" ? "yes" : "no" },
            consents: { enrolment: true, dataPrivacy: true, media: false, crossBorderStorage: false, givenBy: `School, bulk import by ${ctx.user.name}`, givenAt },
          }).returning({ id: s.students.id });
          let gid = guardians.get(r.guardian_phone);
          if (!gid) {
            [{ id: gid }] = await tx.insert(s.guardians).values({ schoolId: ctx.school.id, name: r.guardian_name, relationship: r.guardian_relationship, phone: r.guardian_phone, email: r.guardian_email || null }).returning({ id: s.guardians.id });
            guardians.set(r.guardian_phone, gid);
          }
          await tx.insert(s.studentGuardians).values({ studentId: stu.id, guardianId: gid, isPrimaryFeePayer: true });
          await tx.insert(s.enrolments).values({ schoolId: ctx.school.id, studentId: stu.id, yearId: year.id, streamId: r.streamId, admittedOn: givenAt.slice(0, 10) });
        }
        await tx.insert(s.importRuns).values({ schoolId: ctx.school.id, kind, rows: rows.length, by: ctx.user.id });
        await audit(ctx, "import.students", "school", ctx.school.id, { rows: rows.length }, tx);
        return rows.length;
      });
      revalidatePath("/students");
      return { ok: `Imported ${n} students. Media and cross-border consents were left off; update them per student if the family agreed.` };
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
