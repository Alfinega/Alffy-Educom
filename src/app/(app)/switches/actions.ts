"use server";
import { revalidatePath } from "next/cache";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { Forbidden, requireCtx, requirePerm } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { FEATURES } from "@/lib/rbac";
import type { FormState } from "@/components/action-form";

const sys = (r: string | null) => r === "system_master" || r === "system_admin";

/**
 * Kill switch levels 2–3 (decision 8). Institution Admins switch a feature off for their own school.
 * System Admins can also switch a feature off for the whole platform, or freeze a school read-only ("*").
 * Level 0–1 (whole platform, region) need two System Masters and are not built here.
 */
export async function switchOff(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const v = z.object({
      feature: z.enum(["*", ...Object.keys(FEATURES)] as [string, ...string[]]),
      scope: z.enum(["school", "platform"]).default("school"),
      reason: z.string().trim().min(5, "Say why (at least 5 characters). Everyone affected sees this."),
    }).parse(Object.fromEntries(fd));
    const isSys = sys(ctx.user.systemRole);
    if (!isSys && !ctx.perms.has("switches.manage")) throw new Forbidden();
    if (v.feature === "*" && !isSys) throw new Forbidden("Only a System Admin can freeze a whole school. An Institution Admin can't freeze their own school.");
    if (v.scope === "platform" && !isSys) throw new Forbidden("Only a System Admin can switch a feature off for all schools.");
    if (v.feature === "*" && v.scope === "platform") throw new UserError("Freezing the whole platform is a level 0 switch and needs two System Masters.");
    const schoolId = v.scope === "platform" ? null : ctx.school.id;
    const dup = await db.query.killSwitches.findFirst({ where: and(eq(s.killSwitches.feature, v.feature), isNull(s.killSwitches.liftedAt), schoolId ? eq(s.killSwitches.schoolId, schoolId) : isNull(s.killSwitches.schoolId)) });
    if (dup) throw new UserError("That is already switched off.");
    const [k] = await db.insert(s.killSwitches).values({ schoolId, feature: v.feature, reason: v.reason, by: ctx.user.id, byRank: ctx.rank }).returning();
    await audit(ctx, "killswitch.on", "kill_switch", k.id, { feature: v.feature, scope: v.scope, reason: v.reason });
    revalidatePath("/", "layout");
    return v.feature === "*" ? "School frozen: everyone can read, nobody can change anything." : `${FEATURES[v.feature].label} switched off${schoolId ? " for this school" : " for every school"}.`;
  });
}

export async function switchOn(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const k = await db.query.killSwitches.findFirst({ where: eq(s.killSwitches.id, z.uuid().parse(fd.get("id"))) });
    if (!k || k.liftedAt || (k.schoolId && k.schoolId !== ctx.school.id)) throw new UserError("Not found");
    if (!sys(ctx.user.systemRole) && !ctx.perms.has("switches.manage")) throw new Forbidden();
    if (ctx.rank < k.byRank) throw new Forbidden("This was switched off by EDUCOM. Only EDUCOM can switch it back on.");
    if (!k.schoolId && !sys(ctx.user.systemRole)) throw new Forbidden();
    await db.update(s.killSwitches).set({ liftedAt: new Date(), liftedBy: ctx.user.id }).where(eq(s.killSwitches.id, k.id));
    await audit(ctx, "killswitch.off", "kill_switch", k.id, { feature: k.feature });
    revalidatePath("/", "layout");
    return "Switched back on.";
  });
}

/** Security & Privacy settings. Schools can only be stricter than EDUCOM's defaults: never fewer protections. */
export async function saveSecurity(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const v = z.object({
      mfaRoles: z.array(z.enum(["institution_admin", "hod", "staff"])),
      maxSessions: z.coerce.number().int().min(1, "At least 1").max(5, "EDUCOM allows at most 5 devices at once"),
      filterStrict: z.boolean(),
      filterExtraWords: z.string().max(2000).transform((x) => [...new Set(x.split(/[,\n]/).map((w) => w.trim().toLowerCase()).filter(Boolean))].slice(0, 200)),
    }).parse({ mfaRoles: fd.getAll("mfaRoles"), maxSessions: fd.get("maxSessions"), filterStrict: fd.get("filterStrict") === "on", filterExtraWords: fd.get("filterExtraWords") ?? "" });
    const before = ctx.school.settings.security;
    await db.update(s.schools).set({ settings: sql`${s.schools.settings} || ${JSON.stringify({ security: v })}::jsonb` }).where(eq(s.schools.id, ctx.school.id));
    await audit(ctx, "settings.security", "school", ctx.school.id, { before, after: v });
    revalidatePath("/", "layout");
    return "Security settings saved.";
  });
}
