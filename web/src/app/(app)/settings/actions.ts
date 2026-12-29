"use server";
import { assertWithinPlan } from "@/lib/billing";
import { revalidatePath } from "next/cache";
import { and, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { Forbidden, requirePerm } from "@/lib/auth";
import { addableRoles } from "@/lib/add-user-rules";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { settingsSchema, memberSchema, schoolPrefsFormSchema, taxSettingsFormSchema } from "@/lib/validation";
import { readableOnWhite } from "@/lib/school-prefs";
import { createUserWithPassword } from "@/lib/credentials";
import { tempPassword } from "@/lib/authority";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";
import { ownCampusId } from "@/lib/campuses";
import { cleanPrefix, PAPERS } from "@/lib/receipt-rules";
import { formId, optionalId, readField, tryReadForm } from "@/lib/form";
import { COUNTRY_CODES } from "@/lib/currency";
import { changeSchoolCountry } from "@/lib/school-currency";
import { saveRecordingSetting } from "@/lib/lesson-recordings";

export async function saveSettings(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const v = settingsSchema.parse({ ...Object.fromEntries(fd), lockAfterSubmit: fd.has("lockAfterSubmit") ? "1" : "", coreMustPass: fd.has("coreMustPass") ? "1" : "" });
    const settings = {
      ...ctx.school.settings,
      // Kept from before: the scales by class level (C-EDU-120) and the new-curriculum promotion rule, which have their own forms.
      grading: { ...ctx.school.settings.grading, courseworkWeight: v.courseworkWeight, passMark: v.passMark, publishing: v.publishing, lockAfterSubmit: v.lockAfterSubmit, scale: v.scale },
      promotion: { ...ctx.school.settings.promotion, minAverage: v.minAverage, maxFailedSubjects: v.maxFailedSubjects, distinctionAverage: v.distinctionAverage, coreMustPass: v.coreMustPass, mode: v.promotionMode, carryOverMax: v.carryOverMax },
      houses: v.houses,
    };
    await db.update(s.schools).set({ name: v.name, motto: v.motto ?? null, address: v.address ?? null, phone: v.phone ?? null, email: v.email ?? null, settings }).where(eq(s.schools.id, ctx.school.id));
    await audit(ctx, "settings.update", "school", ctx.school.id, { before: ctx.school.settings, after: settings });
    revalidatePath("/", "layout");
    return "Settings saved.";
  });
}

export async function addMember(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("members.manage");
    const v = memberSchema.parse({ ...Object.fromEntries(fd), finance: fd.has("finance") ? "1" : "" });
    if (v.role === "hod" && !v.department) throw new UserError("An HOD needs a department");
    // Same level rule as Add user (C-EDU-027): only roles below your own. Parents are added here as before.
    if (v.role !== "parent" && !addableRoles({ systemRole: ctx.user.systemRole, memberships: ctx.memberships }).includes(v.role)) throw new Forbidden("You can only add roles below your own level.");
    let user = await db.query.users.findFirst({ where: eq(s.users.email, v.email) });
    // One login across schools (decision 22): reuse an existing account, otherwise create one.
    let temp: string | null = null;
    if (!user) {
      temp = v.password || tempPassword(); // auto-generated unless the admin typed one; changed at first sign-in either way
      user = await createUserWithPassword({ email: v.email, name: v.name }, temp);
    }
    const exists = await db.query.memberships.findFirst({ where: and(eq(s.memberships.userId, user.id), eq(s.memberships.schoolId, ctx.school.id), eq(s.memberships.role, v.role)) });
    if (exists) throw new UserError("That person already has this role here");
    if (v.role !== "student" && v.role !== "parent") {
      const staffAlready = await db.query.memberships.findFirst({ where: and(eq(s.memberships.userId, user.id), eq(s.memberships.schoolId, ctx.school.id), inArray(s.memberships.role, ["institution_admin", "hod", "staff"])) });
      if (!staffAlready) await assertWithinPlan(ctx.school.id, "staff", 1);
    }
    const [m] = await db.insert(s.memberships).values({ userId: user.id, schoolId: ctx.school.id, role: v.role, department: v.department ?? null, campusId: v.role === "student" || v.role === "parent" ? null : await ownCampusId(ctx.school.id, readField(fd, "campusId", optionalId) ?? null), attributes: v.finance ? { finance: true } : {} }).returning();
    if (v.department) await db.insert(s.departments).values({ schoolId: ctx.school.id, name: v.department }).onConflictDoNothing();
    await audit(ctx, "members.add", "membership", m.id, { email: v.email, role: v.role, department: v.department });
    revalidatePath("/settings");
    return temp ? `Added ${v.name}. Temporary password: ${temp}  They must choose a new one when they first sign in.` : `Added ${v.name} (they already have an EDUCOM account and use their existing password).`;
  });
}

export async function removeMember(fd: FormData) {
  const ctx = await requirePerm("members.manage");
  const f = tryReadForm(fd, { id: formId });
  if (!f) return;
  const { id } = f;
  const m = await db.query.memberships.findFirst({ where: and(eq(s.memberships.id, id), eq(s.memberships.schoolId, ctx.school.id)) });
  if (!m || m.userId === ctx.user.id) return; // can't remove yourself
  if (m.role === "institution_admin") {
    const others = await db.select().from(s.memberships).where(and(eq(s.memberships.schoolId, ctx.school.id), eq(s.memberships.role, "institution_admin"), ne(s.memberships.id, id)));
    if (!others.length) return; // keep at least one admin
  }
  await db.delete(s.memberships).where(eq(s.memberships.id, id));
  await audit(ctx, "members.remove", "membership", id, { role: m.role });
  revalidatePath("/settings");
}

const yearSchema = z.object({ name: z.string().trim().min(4), startsOn: z.iso.date(), endsOn: z.iso.date() }).refine((v) => v.endsOn > v.startsOn, "End must be after start");

export async function addYear(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const v = yearSchema.parse(Object.fromEntries(fd));
    const [y] = await db.insert(s.academicYears).values({ schoolId: ctx.school.id, ...v, isActive: false }).returning();
    // Three terms split evenly; edit dates later.
    const start = new Date(v.startsOn).getTime(), span = (new Date(v.endsOn).getTime() - start) / 3, d = (ms: number) => new Date(ms).toISOString().slice(0, 10);
    await db.insert(s.terms).values([0, 1, 2].map((i) => ({ schoolId: ctx.school.id, yearId: y.id, name: `Term ${i + 1}`, number: i + 1, startsOn: d(start + span * i), endsOn: d(start + span * (i + 1) - 86400000) })));
    await audit(ctx, "years.add", "academic_year", y.id, v);
    revalidatePath("/settings");
    return `Added ${v.name} with three terms.`;
  });
}

export async function activateYear(fd: FormData) {
  const ctx = await requirePerm("settings.manage");
  const f = tryReadForm(fd, { id: formId });
  if (!f) return;
  const { id } = f;
  await db.transaction(async (tx) => {
    const y = await tx.query.academicYears.findFirst({ where: and(eq(s.academicYears.id, id), eq(s.academicYears.schoolId, ctx.school.id)) });
    if (!y) return;
    await tx.update(s.academicYears).set({ isActive: false }).where(eq(s.academicYears.schoolId, ctx.school.id));
    await tx.update(s.academicYears).set({ isActive: true }).where(eq(s.academicYears.id, id));
    await audit(ctx, "years.activate", "academic_year", id, { name: y.name }, tx);
  });
  revalidatePath("/", "layout");
}

const receiptForm = z.object({ receiptPrefix: z.string(), header: z.string().max(200, "Keep the line under 200 characters").default(""), footer: z.string().max(300, "Keep the footer under 300 characters").default(""),
  paper: z.enum(PAPERS, "Choose the paper").default("a4") });

/** Receipt layout and numbering prefix. A new prefix applies to receipts issued from now on; issued numbers never change. */
export async function saveReceiptSettings(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const v = receiptForm.parse(Object.fromEntries(fd));
    const prefix = cleanPrefix(v.receiptPrefix);
    if (!prefix) throw new UserError("Receipt prefix: 2 to 8 letters, digits or dashes, starting with a letter.");
    const settings = { ...ctx.school.settings, receiptPrefix: prefix,
      receipt: { header: v.header.trim(), footer: v.footer.trim(), showBalance: fd.has("showBalance"), showLines: fd.has("showLines"),
        paper: v.paper, showColour: fd.has("showColour"), showSignature: fd.has("showSignature"), showRecordedBy: fd.has("showRecordedBy"), showCheckCode: fd.has("showCheckCode") } };
    await db.update(s.schools).set({ settings }).where(eq(s.schools.id, ctx.school.id));
    await audit(ctx, "settings.receipts", "school", ctx.school.id, { before: { receiptPrefix: ctx.school.settings.receiptPrefix, receipt: ctx.school.settings.receipt ?? null }, after: { receiptPrefix: prefix, receipt: settings.receipt } });
    revalidatePath("/settings");
    return prefix === ctx.school.settings.receiptPrefix ? "Receipt layout saved." : `Receipt layout saved. New receipts will start with ${prefix}; the running number carries on.`;
  });
}

/** The school's colour, how its emails read, and which ways it takes money (C-EDU-039). */
export async function saveSchoolPrefs(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const v = schoolPrefsFormSchema.parse({ ...Object.fromEntries(fd), methods: fd.getAll("methods") });
    if (!v.methods.length) throw new UserError("Keep at least one way to pay.");
    const before = { branding: ctx.school.settings.branding ?? null, communication: ctx.school.settings.communication ?? null, payments: ctx.school.settings.payments ?? null };
    const settings = { ...ctx.school.settings, branding: { colour: v.colour }, communication: { fromName: v.fromName ?? "", replyTo: v.replyTo ?? "" }, payments: { methods: v.methods } };
    await db.update(s.schools).set({ settings }).where(eq(s.schools.id, ctx.school.id));
    await audit(ctx, "settings.school_prefs", "school", ctx.school.id, { before, after: { branding: settings.branding, communication: settings.communication, payments: settings.payments } });
    revalidatePath("/settings");
    return readableOnWhite(v.colour) ? "Saved." : "Saved. That colour is light, so white text on it may be hard to read; a darker shade works better.";
  });
}

/** Withholding tax on payments to suppliers (C-EDU-045). The school enters its own rate and threshold; 0 switches it off. */
export async function saveTaxSettings(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const v = taxSettingsFormSchema.parse(Object.fromEntries(fd));
    const before = ctx.school.settings.tax ?? null;
    const tax = { whtRate: Math.round(v.whtRate * 100) / 100, whtThreshold: v.whtThreshold, tin: v.tin };
    await db.update(s.schools).set({ settings: { ...ctx.school.settings, tax } }).where(eq(s.schools.id, ctx.school.id));
    await audit(ctx, "settings.tax", "school", ctx.school.id, { before, after: tax });
    revalidatePath("/settings");
    revalidatePath("/fees/expenses");
    return tax.whtRate > 0 ? "Saved. New expenses at or over the threshold now have tax withheld." : "Saved. Withholding tax is off.";
  });
}

/** The school's country and currency (C-EDU-080). Only while no money has been recorded in the old currency. */
export async function saveSchoolCountry(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const to = z.enum(COUNTRY_CODES, "Pick a country from the list.").parse(fd.get("country"));
    const c = await changeSchoolCountry(ctx, to);
    revalidatePath("/", "layout");
    return `The school is now in ${c.name}. Amounts are in ${c.currency} (${c.currencyName}) and mobile money prompts go to numbers starting +${c.dial}.`;
  });
}

/** Recorded lessons (C-EDU-125): the school's own switch. The card is only there once EDUCOM has switched recording on. */
export async function saveRecording(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const v = await saveRecordingSetting(ctx, { on: fd.has("on"), told: fd.has("told"), keepDays: Number(fd.get("keepDays")) });
    revalidatePath("/settings");
    return v.on ? "Saved. Teachers now have a Record button in their live lessons." : "Saved. Nobody can record, and recordings can't be watched. The ones already made are still deleted on their last day.";
  });
}
