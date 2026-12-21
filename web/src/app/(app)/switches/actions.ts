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
import { wideLiftStep, wideSwitchApprovalProblem, wideSwitchRequestProblem } from "@/lib/chain-rules";
import type { FormState } from "@/components/action-form";
import { flag, readField } from "@/lib/form";

const sys = (r: string | null) => r === "system_master" || r === "system_admin";

/**
 * Kill switch levels 2–3 (decision 8). Institution Admins switch a feature off for their own school.
 * System Admins can also switch a feature off for the whole platform, or freeze a school read-only ("*").
 * Levels 0–1 (whole platform, one region) go through requestWideSwitch and a System Master's approval below.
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
    if (v.feature === "*" && v.scope === "platform") throw new UserError("Freezing the whole platform is a level 0 switch: ask for it under \"Region and platform\" below. It needs two System Masters.");
    const schoolId = v.scope === "platform" ? null : ctx.school.id;
    const dup = await db.query.killSwitches.findFirst({ where: and(eq(s.killSwitches.feature, v.feature), isNull(s.killSwitches.liftedAt), schoolId ? eq(s.killSwitches.schoolId, schoolId) : isNull(s.killSwitches.schoolId)) });
    if (dup) throw new UserError("That is already switched off.");
    const [k] = await db.insert(s.killSwitches).values({ schoolId, feature: v.feature, reason: v.reason, by: ctx.user.id, byRank: ctx.rank, level: v.feature === "*" ? 2 : 3 }).returning();
    await audit(ctx, "killswitch.on", "kill_switch", k.id, { feature: v.feature, scope: v.scope, reason: v.reason });
    revalidatePath("/", "layout");
    return v.feature === "*" ? "School frozen: everyone can read, nobody can change anything." : `${FEATURES[v.feature].label} switched off${schoolId ? " for this school" : " for every school"}.`;
  });
}

export async function switchOn(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const k = await db.query.killSwitches.findFirst({ where: eq(s.killSwitches.id, z.uuid().parse(fd.get("id"))) });
    if (!k || k.liftedAt || k.status !== "active" || (k.schoolId && k.schoolId !== ctx.school.id)) throw new UserError("Not found");
    if (k.level <= 1) {
      // Region and platform switches: a System Master lifts level 1; level 0 needs a second Master to confirm.
      const step = wideLiftStep(k.level, { id: ctx.user.id, systemRole: ctx.user.systemRole }, k.liftRequestedBy);
      if (step === "ask") {
        await db.update(s.killSwitches).set({ liftRequestedBy: ctx.user.id }).where(eq(s.killSwitches.id, k.id));
        await audit(ctx, "killswitch.lift_asked", "kill_switch", k.id, { level: k.level });
        revalidatePath("/", "layout");
        return "Asked. A second System Master must confirm before the platform comes back on.";
      }
      if (step !== "lift") throw new Forbidden(step);
      await db.update(s.killSwitches).set({ liftedAt: new Date(), liftedBy: ctx.user.id }).where(eq(s.killSwitches.id, k.id));
      await audit(ctx, "killswitch.off", "kill_switch", k.id, { feature: k.feature, level: k.level, region: k.region });
      revalidatePath("/", "layout");
      return "Switched back on.";
    }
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
    }).parse({ mfaRoles: fd.getAll("mfaRoles"), maxSessions: fd.get("maxSessions"), filterStrict: readField(fd, "filterStrict", flag), filterExtraWords: fd.get("filterExtraWords") ?? "" });
    const before = ctx.school.settings.security;
    await db.update(s.schools).set({ settings: sql`${s.schools.settings} || ${JSON.stringify({ security: v })}::jsonb` }).where(eq(s.schools.id, ctx.school.id));
    await audit(ctx, "settings.security", "school", ctx.school.id, { before, after: v });
    revalidatePath("/", "layout");
    return "Security settings saved.";
  });
}

/** Level 1 (one region) or level 0 (whole platform): asked for here, live only once a System Master approves. */
export async function requestWideSwitch(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const v = z.object({
      level: z.coerce.number().pipe(z.union([z.literal(0), z.literal(1)])),
      region: z.string().trim().toUpperCase().optional(),
      feature: z.enum(["*", ...Object.keys(FEATURES)] as [string, ...string[]]),
      reason: z.string().trim().min(10, "Say why (at least 10 characters). Every school affected sees this."),
    }).parse(Object.fromEntries(fd));
    const problem = wideSwitchRequestProblem(v.level, { id: ctx.user.id, systemRole: ctx.user.systemRole });
    if (problem) throw new Forbidden(problem);
    if (v.level === 1 && !/^[A-Z]{2}$/.test(v.region ?? "")) throw new UserError("Pick the region (country) to switch off.");
    if (v.level === 0 && v.feature !== "*") throw new UserError("Level 0 freezes the whole platform. To switch one feature off everywhere, use a level 3 switch above.");
    const region = v.level === 1 ? v.region! : null;
    const dup = await db.query.killSwitches.findFirst({ where: and(isNull(s.killSwitches.schoolId), isNull(s.killSwitches.liftedAt), eq(s.killSwitches.feature, v.feature),
      region ? eq(s.killSwitches.region, region) : isNull(s.killSwitches.region), sql`${s.killSwitches.status} in ('pending','active')`) });
    if (dup) throw new UserError(dup.status === "pending" ? "That is already waiting for approval." : "That is already switched off.");
    const [k] = await db.insert(s.killSwitches).values({ schoolId: null, region, level: v.level, feature: v.feature, reason: v.reason, by: ctx.user.id, byRank: ctx.rank, status: "pending" }).returning();
    await audit(ctx, "killswitch.requested", "kill_switch", k.id, { level: v.level, region, feature: v.feature, reason: v.reason });
    revalidatePath("/switches");
    revalidatePath("/platform");
    return `Asked. It goes live when ${v.level === 0 ? "a second System Master" : "a System Master"} approves.`;
  });
}

export async function decideWideSwitch(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const { id, decision } = z.object({ id: z.uuid(), decision: z.enum(["approve", "reject"]) }).parse(Object.fromEntries(fd));
    const k = await db.query.killSwitches.findFirst({ where: eq(s.killSwitches.id, id) });
    if (!k || k.status !== "pending") throw new UserError("This request has already been decided.");
    const problem = wideSwitchApprovalProblem(k.level, { id: ctx.user.id, systemRole: ctx.user.systemRole }, k.by ?? "");
    if (problem) throw new Forbidden(problem);
    await db.update(s.killSwitches).set(decision === "approve"
      ? { status: "active", approvedBy: ctx.user.id, approvedAt: new Date(), createdAt: new Date() }
      : { status: "rejected", approvedBy: ctx.user.id, approvedAt: new Date() }).where(and(eq(s.killSwitches.id, id), eq(s.killSwitches.status, "pending")));
    await audit(ctx, decision === "approve" ? "killswitch.approved" : "killswitch.rejected", "kill_switch", id, { level: k.level, region: k.region, feature: k.feature });
    revalidatePath("/", "layout");
    return decision === "approve" ? "Approved. It is live now." : "Rejected.";
  });
}
