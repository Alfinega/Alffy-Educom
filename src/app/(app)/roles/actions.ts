"use server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { requirePerm } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { GRANTABLE } from "@/lib/rbac";
import type { FormState } from "@/components/action-form";

const roleSchema = z.object({
  id: z.union([z.uuid(), z.literal("")]).optional(),
  name: z.string().trim().min(2, "Name the role").max(60),
  description: z.string().trim().max(300).optional(),
  perms: z.array(z.string()).transform((p) => p.filter((x) => GRANTABLE.has(x as never))).pipe(z.array(z.string()).min(1, "Tick at least one permission")),
});

export async function saveRole(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("roles.manage");
    const v = roleSchema.parse({ ...Object.fromEntries(fd), perms: fd.getAll("perms") });
    const clash = await db.query.customRoles.findFirst({ where: and(eq(s.customRoles.schoolId, ctx.school.id), eq(s.customRoles.name, v.name)) });
    if (clash && clash.id !== v.id) throw new UserError("A role with that name already exists");
    if (v.id) {
      const r = await db.update(s.customRoles).set({ name: v.name, description: v.description || null, perms: v.perms })
        .where(and(eq(s.customRoles.id, v.id), eq(s.customRoles.schoolId, ctx.school.id))).returning();
      if (!r.length) throw new UserError("Role not found");
      await audit(ctx, "roles.update", "custom_role", v.id, { name: v.name, perms: v.perms });
    } else {
      const [r] = await db.insert(s.customRoles).values({ schoolId: ctx.school.id, name: v.name, description: v.description || null, perms: v.perms }).returning();
      await audit(ctx, "roles.create", "custom_role", r.id, { name: v.name, perms: v.perms });
    }
    revalidatePath("/roles");
    return `Saved “${v.name}” with ${v.perms.length} permission${v.perms.length === 1 ? "" : "s"}.`;
  });
}

export async function deleteRole(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("roles.manage");
    const id = z.uuid().parse(fd.get("id"));
    const [r] = await db.delete(s.customRoles).where(and(eq(s.customRoles.id, id), eq(s.customRoles.schoolId, ctx.school.id))).returning();
    if (!r) throw new UserError("Role not found");
    await audit(ctx, "roles.delete", "custom_role", id, { name: r.name });
    revalidatePath("/roles");
    return `Deleted “${r.name}”. Anyone who had it has lost those permissions.`;
  });
}

export async function assignRole(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("roles.manage");
    const v = z.object({ membershipId: z.uuid("Choose a person"), roleId: z.uuid("Choose a role"), op: z.enum(["add", "remove"]).default("add") }).parse(Object.fromEntries(fd));
    const m = await db.query.memberships.findFirst({ where: and(eq(s.memberships.id, v.membershipId), eq(s.memberships.schoolId, ctx.school.id)) });
    const r = await db.query.customRoles.findFirst({ where: and(eq(s.customRoles.id, v.roleId), eq(s.customRoles.schoolId, ctx.school.id)) });
    if (!m || !r) throw new UserError("Not found");
    // Custom roles are for staff. Students and parents keep their fixed, relationship-based access.
    if (!["staff", "hod"].includes(m.role)) throw new UserError("Custom roles can be given to staff and HODs only.");
    if (v.op === "add") await db.insert(s.membershipRoles).values({ membershipId: m.id, roleId: r.id }).onConflictDoNothing();
    else await db.delete(s.membershipRoles).where(and(eq(s.membershipRoles.membershipId, m.id), eq(s.membershipRoles.roleId, r.id)));
    await audit(ctx, v.op === "add" ? "roles.assign" : "roles.unassign", "membership", m.id, { role: r.name });
    revalidatePath("/roles");
    return v.op === "add" ? `Gave “${r.name}”. It applies from their next page load.` : `Removed “${r.name}”.`;
  });
}
