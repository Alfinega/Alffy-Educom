"use server";
import { revalidatePath } from "next/cache";
import { and, count, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { Forbidden, requirePerm, type Ctx } from "@/lib/auth";
import { campusCode, campusLimit } from "@/lib/campus-rules";
import { ownCampusId } from "@/lib/campuses";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";
import { optionalId, readField } from "@/lib/form";

const text = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);
const campusSchema = z.object({
  name: z.string().trim().min(2, "Give the campus a name").max(80),
  code: text(12),
  district: text(60),
  address: text(200),
  phone: text(30),
});
const deptSchema = z.object({
  name: z.string().trim().min(2, "Give the department a name").max(60),
  kind: z.enum(["academic", "office"]).default("academic"),
});

/** Adding, removing and renaming campuses is for school-wide admins, not an admin tied to one campus. */
function schoolWide(ctx: Ctx) {
  if (campusLimit(ctx.memberships, ctx.user.systemRole) !== null) throw new Forbidden("Only a school-wide admin can change the school's campuses.");
}

const done = () => { revalidatePath("/campuses"); revalidatePath("/", "layout"); };

export async function addCampus(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    schoolWide(ctx);
    const v = campusSchema.parse(Object.fromEntries(fd));
    const code = campusCode(v.name, v.code);
    const [{ n }] = await db.select({ n: count() }).from(s.campuses).where(eq(s.campuses.schoolId, ctx.school.id));
    const [row] = await db.insert(s.campuses).values({ schoolId: ctx.school.id, name: v.name, code, district: v.district, address: v.address, phone: v.phone, isMain: n === 0 })
      .onConflictDoNothing().returning();
    if (!row) throw new UserError("A campus with that name or code already exists.");
    await audit(ctx, "campus.add", "campus", row.id, { name: v.name, code });
    done();
    return `Added ${v.name} (${code}).`;
  });
}

export async function updateCampus(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    schoolWide(ctx);
    const id = z.uuid().parse(fd.get("id"));
    const v = campusSchema.parse(Object.fromEntries(fd));
    const [row] = await db.update(s.campuses).set({ name: v.name, code: campusCode(v.name, v.code), district: v.district, address: v.address, phone: v.phone })
      .where(and(eq(s.campuses.id, id), eq(s.campuses.schoolId, ctx.school.id))).returning().catch(() => [] as never[]);
    if (!row) throw new UserError("Couldn't save: the name or code may already be used by another campus.");
    await audit(ctx, "campus.update", "campus", id, v);
    done();
    return `Saved ${v.name}.`;
  });
}

export async function makeMainCampus(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    schoolWide(ctx);
    const id = z.uuid().parse(fd.get("id"));
    await db.transaction(async (tx) => {
      const c = await tx.query.campuses.findFirst({ where: and(eq(s.campuses.id, id), eq(s.campuses.schoolId, ctx.school.id)) });
      if (!c) throw new UserError("Campus not found.");
      await tx.update(s.campuses).set({ isMain: false }).where(eq(s.campuses.schoolId, ctx.school.id));
      await tx.update(s.campuses).set({ isMain: true }).where(eq(s.campuses.id, id));
      await audit(ctx, "campus.main", "campus", id, {}, tx);
    });
    done();
    return "Main campus changed.";
  });
}

export async function removeCampus(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    schoolWide(ctx);
    const id = z.uuid().parse(fd.get("id"));
    const c = await db.query.campuses.findFirst({ where: and(eq(s.campuses.id, id), eq(s.campuses.schoolId, ctx.school.id)) });
    if (!c) throw new UserError("Campus not found.");
    if (c.isMain) throw new UserError("Make another campus the main campus before removing this one.");
    const [[st], [mem]] = await Promise.all([
      db.select({ n: count() }).from(s.streams).where(eq(s.streams.campusId, id)),
      db.select({ n: count() }).from(s.memberships).where(eq(s.memberships.campusId, id)),
    ]);
    if (st.n || mem.n) throw new UserError(`Move this campus's ${st.n} classes and ${mem.n} staff to another campus first.`);
    await db.delete(s.campuses).where(eq(s.campuses.id, id));
    await audit(ctx, "campus.remove", "campus", id, { name: c.name });
    done();
    return `Removed ${c.name}.`;
  });
}

export async function setStreamCampus(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    schoolWide(ctx);
    const streamId = z.uuid().parse(fd.get("streamId"));
    const campusId = await ownCampusId(ctx.school.id, readField(fd, "campusId", optionalId) ?? null);
    const [row] = await db.update(s.streams).set({ campusId }).where(and(eq(s.streams.id, streamId), eq(s.streams.schoolId, ctx.school.id))).returning();
    if (!row) throw new UserError("Class not found.");
    await audit(ctx, "campus.stream", "stream", streamId, { campusId });
    done();
    return "Class moved.";
  });
}

export async function setMemberCampus(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("members.manage");
    schoolWide(ctx);
    const membershipId = z.uuid().parse(fd.get("membershipId"));
    const campusId = await ownCampusId(ctx.school.id, readField(fd, "campusId", optionalId) ?? null);
    const m = await db.query.memberships.findFirst({ where: and(eq(s.memberships.id, membershipId), eq(s.memberships.schoolId, ctx.school.id)) });
    if (!m) throw new UserError("Person not found.");
    if (m.role === "student" || m.role === "parent") throw new UserError("Students and parents follow their class's campus.");
    await db.update(s.memberships).set({ campusId }).where(eq(s.memberships.id, membershipId));
    await audit(ctx, "campus.member", "membership", membershipId, { campusId });
    done();
    return campusId ? "Campus set." : "Now works across every campus.";
  });
}

export async function addDepartment(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const v = deptSchema.parse(Object.fromEntries(fd));
    const campusId = await ownCampusId(ctx.school.id, readField(fd, "campusId", optionalId) ?? null);
    const [row] = await db.insert(s.departments).values({ schoolId: ctx.school.id, name: v.name, kind: v.kind, campusId }).onConflictDoNothing().returning();
    if (!row) throw new UserError("That department already exists.");
    await audit(ctx, "department.add", "department", row.id, { name: v.name, kind: v.kind, campusId });
    done();
    return `Added ${v.name}.`;
  });
}

/** Renaming also renames it on every staff role and subject that uses the old name. */
export async function renameDepartment(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const id = z.uuid().parse(fd.get("id"));
    const v = deptSchema.parse(Object.fromEntries(fd));
    const campusId = await ownCampusId(ctx.school.id, readField(fd, "campusId", optionalId) ?? null);
    await db.transaction(async (tx) => {
      const d = await tx.query.departments.findFirst({ where: and(eq(s.departments.id, id), eq(s.departments.schoolId, ctx.school.id)) });
      if (!d) throw new UserError("Department not found.");
      if (d.name !== v.name) {
        const clash = await tx.query.departments.findFirst({ where: and(eq(s.departments.schoolId, ctx.school.id), eq(s.departments.name, v.name)) });
        if (clash) throw new UserError("Another department already has that name.");
        await tx.update(s.memberships).set({ department: v.name }).where(and(eq(s.memberships.schoolId, ctx.school.id), eq(s.memberships.department, d.name)));
        await tx.update(s.subjects).set({ department: v.name }).where(and(eq(s.subjects.schoolId, ctx.school.id), eq(s.subjects.department, d.name)));
      }
      await tx.update(s.departments).set({ name: v.name, kind: v.kind, campusId }).where(eq(s.departments.id, id));
      await audit(ctx, "department.update", "department", id, { from: d.name, to: v.name, kind: v.kind, campusId }, tx);
    });
    done();
    return "Department saved.";
  });
}

export async function removeDepartment(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const id = z.uuid().parse(fd.get("id"));
    const d = await db.query.departments.findFirst({ where: and(eq(s.departments.id, id), eq(s.departments.schoolId, ctx.school.id)) });
    if (!d) throw new UserError("Department not found.");
    const [[mem], [sub]] = await Promise.all([
      db.select({ n: count() }).from(s.memberships).where(and(eq(s.memberships.schoolId, ctx.school.id), eq(s.memberships.department, d.name))),
      db.select({ n: count() }).from(s.subjects).where(and(eq(s.subjects.schoolId, ctx.school.id), eq(s.subjects.department, d.name))),
    ]);
    if (mem.n || sub.n) throw new UserError(`${d.name} still has ${mem.n} staff and ${sub.n} subjects. Move them first.`);
    await db.delete(s.departments).where(eq(s.departments.id, id));
    await audit(ctx, "department.remove", "department", id, { name: d.name });
    done();
    return `Removed ${d.name}.`;
  });
}
