"use server";
import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { Forbidden, requirePerm, type Ctx } from "@/lib/auth";
import { isSystemStaff } from "@/lib/chain-rules";
import { UserError } from "@/lib/errors";
import { DEFAULT_REQUEST_DAYS, dueOn, DATA_KINDS } from "@/lib/privacy-rules";
import { todayUG } from "@/lib/queries";
import type { FormState } from "@/components/action-form";
import { many, readField } from "@/lib/form";

const txt = (min: number, max: number, msg: string) => z.string().trim().min(min, msg).max(max);
const opt = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");
const kampala = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Pick a date and time").transform((v) => new Date(`${v}:00+03:00`));

/** "platform" scope (records about EDUCOM itself) is for EDUCOM System Admins and Masters only. */
function scopeOf(ctx: Ctx, fd: FormData): string | null {
  if (readField(fd, "scope", z.string().max(100).optional()) === "platform") {
    if (!isSystemStaff(ctx.user.systemRole)) throw new Forbidden("Only EDUCOM staff keep platform-wide records.");
    return null;
  }
  return ctx.school.id;
}
const where = (table: typeof s.dataRequests | typeof s.dataBreaches, schoolId: string | null) => schoolId ? eq(table.schoolId, schoolId) : isNull(table.schoolId);
const done = () => revalidatePath("/privacy");

export async function savePrivacySettings(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const v = z.object({ dpoName: txt(3, 120, "Name the data protection officer"), dpoContact: txt(5, 160, "Give a phone or email"), requestDays: z.coerce.number().int().min(1).max(90), exportsPerDay: z.coerce.number().int().min(1, "At least 1").max(500, "At most 500").default(20), recordsPerHour: z.coerce.number().int().min(100, "At least 100").max(100000, "At most 100,000").default(1000) }).parse(Object.fromEntries(fd));
    const settings = { ...ctx.school.settings, privacy: v };
    await db.update(s.schools).set({ settings }).where(eq(s.schools.id, ctx.school.id));
    await audit(ctx, "privacy.settings", "school", ctx.school.id, v);
    done();
    return "Saved.";
  });
}

export async function addRequest(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const schoolId = scopeOf(ctx, fd);
    const v = z.object({
      requesterName: txt(2, 120, "Who asked?"), requesterContact: txt(3, 160, "How to reach them"),
      relation: z.enum(["self", "parent", "guardian", "staff", "other"]), aboutName: opt(120),
      kind: z.enum(["access", "correction", "deletion", "objection", "other"]), details: txt(5, 2000, "Say what they asked for"),
      receivedOn: day,
    }).parse(Object.fromEntries(fd));
    const days = schoolId ? ctx.school.settings.privacy?.requestDays ?? DEFAULT_REQUEST_DAYS : DEFAULT_REQUEST_DAYS;
    if (v.receivedOn > todayUG()) throw new UserError("The date received can't be in the future.");
    const [r] = await db.insert(s.dataRequests).values({ ...v, schoolId, dueOn: dueOn(v.receivedOn, days) }).returning();
    await audit({ ...ctx, school: schoolId ? ctx.school : null }, "privacy.request.add", "data_request", r.id, { kind: v.kind });
    done();
    return `Recorded. Answer by ${r.dueOn}.`;
  });
}

export async function updateRequest(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const schoolId = scopeOf(ctx, fd);
    const v = z.object({ id: z.uuid(), status: z.enum(["open", "in_progress", "completed", "refused"]), outcome: opt(2000) }).parse(Object.fromEntries(fd));
    if ((v.status === "completed" || v.status === "refused") && !v.outcome) throw new UserError("Say what was done, or why it was refused.");
    const closed = v.status === "completed" || v.status === "refused";
    const [r] = await db.update(s.dataRequests).set({ status: v.status, outcome: v.outcome, handledBy: ctx.user.id, closedAt: closed ? new Date() : null })
      .where(and(eq(s.dataRequests.id, v.id), where(s.dataRequests, schoolId))).returning();
    if (!r) throw new UserError("Request not found.");
    await audit({ ...ctx, school: schoolId ? ctx.school : null }, "privacy.request.update", "data_request", r.id, { status: v.status });
    done();
    return "Saved.";
  });
}

export async function addBreach(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const schoolId = scopeOf(ctx, fd);
    const v = z.object({
      discoveredAt: kampala, summary: txt(10, 2000, "Say what happened"), containment: opt(2000),
      peopleAffected: z.string().trim().optional().transform((x) => (x ? Number(x) : null)).pipe(z.number().int().min(0).nullable()),
    }).parse(Object.fromEntries(fd));
    const dataKinds = readField(fd, "dataKinds", many(z.enum(DATA_KINDS, "Choose kinds of data from the list"), DATA_KINDS.length));
    if (v.discoveredAt.getTime() > Date.now() + 5 * 60_000) throw new UserError("The time found can't be in the future.");
    const [b] = await db.insert(s.dataBreaches).values({ ...v, dataKinds, schoolId, recordedBy: ctx.user.id }).returning();
    await audit({ ...ctx, school: schoolId ? ctx.school : null }, "privacy.breach.add", "data_breach", b.id, { dataKinds, peopleAffected: v.peopleAffected });
    done();
    return "Breach recorded. Report it to the Personal Data Protection Office and tell the people affected as your adviser directs, then mark each step here.";
  });
}

export async function markBreach(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const schoolId = scopeOf(ctx, fd);
    const v = z.object({ id: z.uuid(), step: z.enum(["reported", "notified", "closed"]) }).parse(Object.fromEntries(fd));
    const col = { reported: { reportedToRegulatorAt: new Date() }, notified: { peopleNotifiedAt: new Date() }, closed: { closedAt: new Date() } }[v.step];
    const [b] = await db.update(s.dataBreaches).set(col).where(and(eq(s.dataBreaches.id, v.id), where(s.dataBreaches, schoolId))).returning();
    if (!b) throw new UserError("Breach record not found.");
    await audit({ ...ctx, school: schoolId ? ctx.school : null }, `privacy.breach.${v.step}`, "data_breach", b.id);
    done();
    return "Saved.";
  });
}
