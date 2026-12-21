"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { requirePerm, requireWrite, Forbidden } from "@/lib/auth";
import { screen } from "@/lib/content-filter";
import { UserError } from "@/lib/errors";
import { openCase } from "@/lib/moderation";
import { myStudents } from "@/lib/queries";
import { CASE_CATEGORIES, type CaseCategory } from "@/lib/safeguarding";
import type { FormState } from "@/components/action-form";
import { flag, readField, text as textField } from "@/lib/form";

const cat = z.enum(Object.keys(CASE_CATEGORIES) as [CaseCategory, ...CaseCategory[]]);

/** Child Safety Override: any teacher or above can flag a student. It goes straight to the admin and safeguarding leads. */
export async function flagConcern(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("safeguarding.flag");
    const v = z.object({ studentId: z.uuid("Choose the student"), category: cat, severity: z.enum(["urgent", "high", "normal"]), summary: z.string().trim().min(10, "Describe what you saw or heard (at least 10 characters)").max(4000) }).parse(Object.fromEntries(fd));
    const st = await db.query.students.findFirst({ where: and(eq(s.students.id, v.studentId), eq(s.students.schoolId, ctx.school.id)) });
    if (!st) throw new UserError("Student not found");
    await openCase(ctx, { studentId: st.id, source: "staff", category: v.category, severity: v.severity, summary: v.summary });
    revalidatePath("/safeguarding");
    return "Thank you. The safeguarding lead and school admin have been alerted. Don't investigate yourself or promise the child secrecy.";
  });
}

/** "Report a concern" for students and parents. Never blocked by the content filter: a report must always get through. */
export async function reportConcern(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireWrite();
    if (!ctx.perms.has("safeguarding.report") && !ctx.perms.has("safeguarding.flag")) throw new Forbidden();
    const v = z.object({ category: cat, about: z.union([z.uuid(), z.literal("")]).optional(), summary: z.string().trim().min(5, "Tell us a little about what happened").max(4000) }).parse(Object.fromEntries(fd));
    const mine = await myStudents(ctx.school.id, ctx.user.id);
    const studentId = v.about && mine.some((x) => x.id === v.about) ? v.about : (mine.length === 1 ? mine[0].id : null);
    const sev = v.category === "self_harm" || v.category === "abuse" || v.category === "grooming" || screen(v.summary, { minor: true }).flag?.severity === "urgent" ? "urgent" : "high";
    await openCase(ctx, { studentId, source: "report", category: v.category, severity: sev, summary: v.summary });
    revalidatePath("/safeguarding");
    return "Thank you for telling us. A trusted adult at school has been alerted and will follow up with you. If anyone is in danger right now, call 999 or the free child helpline 116.";
  });
}

async function managed(fd: FormData) {
  const ctx = await requirePerm("safeguarding.manage");
  const c = await db.query.safeguardingCases.findFirst({ where: and(eq(s.safeguardingCases.id, z.uuid().parse(fd.get("caseId"))), eq(s.safeguardingCases.schoolId, ctx.school.id)) });
  if (!c) throw new UserError("Case not found");
  return { ctx, c };
}

export async function addNote(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const { ctx, c } = await managed(fd);
    const note = z.string().trim().min(2, "Write a note").max(4000).parse(fd.get("note"));
    await db.insert(s.safeguardingNotes).values({ caseId: c.id, by: ctx.user.id, note });
    if (c.status === "open") await db.update(s.safeguardingCases).set({ status: "in_progress" }).where(eq(s.safeguardingCases.id, c.id));
    await audit(ctx, "safeguarding.note", "safeguarding_case", c.id);
    revalidatePath(`/safeguarding/${c.id}`);
    return "Note added.";
  });
}

export async function updateCase(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const { ctx, c } = await managed(fd);
    const v = z.object({ status: z.enum(["open", "in_progress", "closed"]), assignedTo: z.union([z.uuid(), z.literal("")]), outcome: z.string().trim().max(2000).optional() }).parse(Object.fromEntries(fd));
    if (v.status === "closed" && !v.outcome) throw new UserError("Record the outcome before closing the case.");
    await db.update(s.safeguardingCases).set({ status: v.status, assignedTo: v.assignedTo || null, outcome: v.outcome || null, closedAt: v.status === "closed" ? new Date() : null }).where(eq(s.safeguardingCases.id, c.id));
    await audit(ctx, "safeguarding.update", "safeguarding_case", c.id, { status: v.status, assignedTo: v.assignedTo });
    revalidatePath(`/safeguarding/${c.id}`);
    revalidatePath("/safeguarding");
    return "Case updated.";
  });
}

/** Try the filter without saving anything. */
export async function testFilter(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("safeguarding.manage");
    const text = readField(fd, "text", textField(5000));
    const sec = ctx.school.settings.security;
    const r = screen(text, { strict: sec?.filterStrict, extraWords: sec?.filterExtraWords, minor: readField(fd, "minor", flag) });
    const verdict = { allow: "Allowed", mask: "Allowed with words hidden", block: "Blocked" }[r.action];
    return `${verdict}${r.categories.length ? ` (${r.categories.join(", ")})` : ""}${r.flag ? `. Would open a ${r.flag.severity} safeguarding case.` : "."}${r.action === "mask" ? ` Shown as: “${r.text}”` : ""}`;
  });
}
