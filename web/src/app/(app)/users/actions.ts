"use server";
import { fill } from "@/lib/i18n-dict";
import { tFor } from "@/lib/i18n";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { endSessions, Forbidden, refuseInSupportSession, requirePerm } from "@/lib/auth";
import { authorityOver, tempPassword } from "@/lib/authority";
import { UserError } from "@/lib/errors";
import { send } from "@/lib/messaging";
import { setPassword } from "@/lib/credentials";
import { primaryContacts } from "@/lib/queries";
import { FEATURES, STRIKES } from "@/lib/rbac";
import type { FormState } from "@/components/action-form";
import { onSanction } from "@/lib/notify-events";
import { flag, readField } from "@/lib/form";

const uid = () => z.uuid();
const done = (id: string) => { revalidatePath("/users"); revalidatePath(`/users/${id}`); };

const sanctionSchema = z.object({
  userId: z.uuid(),
  level: z.coerce.number().int().min(1).max(5),
  reason: z.string().trim().min(5, "Give a reason the person will see (at least 5 characters)").max(500),
  days: z.union([z.literal(""), z.coerce.number().int().min(1).max(3650)]).optional(),
  scope: z.enum(["school", "platform"]).default("school"),
  features: z.array(z.enum(Object.keys(FEATURES) as [string, ...string[]])).default([]),
}).refine((v) => v.level !== 2 || v.features.length > 0, { message: "Choose at least one feature to restrict", path: ["features"] })
  .refine((v) => v.level !== 2 || (v.days && v.days <= 30), { message: "A restriction lasts 1 to 30 days", path: ["days"] });

export async function applySanction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("members.manage", "users.discipline");
    const v = sanctionSchema.parse({ ...Object.fromEntries(fd), features: fd.getAll("features") });
    const a = await authorityOver(ctx, v.userId, { level: v.level });
    if (v.level === 5 && !a.sys) throw new Forbidden("Only a System Admin or above can terminate an account. Use a lock (strike 4) instead.");
    if (v.scope === "platform" && !a.sys) throw new Forbidden("Only a System Admin can act across all schools.");
    const expiresAt = v.days ? new Date(Date.now() + v.days * 86_400_000) : null;
    const [row] = await db.insert(s.userSanctions).values({
      userId: v.userId, schoolId: v.level === 5 || v.scope === "platform" ? null : ctx.school.id, level: v.level, features: v.level === 2 ? v.features : [],
      reason: v.reason, expiresAt, by: ctx.user.id, byRank: ctx.rank,
    }).returning();
    if (v.level >= 4 && (v.level === 5 || v.scope === "platform")) await endSessions(v.userId);
    await audit(ctx, "user.sanction", "user", v.userId, { level: v.level, reason: v.reason, expiresAt, features: v.features, sanctionId: row.id });
    await onSanction(v.userId, v.level, v.reason);
    // Strike 3 and above on a child: the parent is told (spec 5.5).
    let note = "";
    if (v.level >= 3) {
      const kid = await db.query.students.findFirst({ where: and(eq(s.students.userId, v.userId), eq(s.students.schoolId, ctx.school.id)) });
      const c = kid && (await primaryContacts([kid.id])).get(kid.id);
      if (c) {
        try {
          const { t } = await tFor(c.language);
          await send(ctx.school.id, [{ channel: "sms", to: c.phone, kind: "sanction", body: `${ctx.school.name}: ${fill(v.level === 3 ? t("%s's EDUCOM account has been suspended (read-only). Reason: %s. Please contact the school.") : t("%s's EDUCOM account has been locked. Reason: %s. Please contact the school."), kid!.firstName, v.reason)}` }]);
          note = " The parent has been told by SMS.";
        } catch (e) { note = ` The parent could not be told by SMS: ${(e as Error).message}`; }
      }
    }
    done(v.userId);
    return `${STRIKES[v.level]} applied.${note}`;
  });
}

export async function liftSanction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("members.manage", "users.discipline");
    const id = uid().parse(fd.get("id"));
    const x = await db.query.userSanctions.findFirst({ where: eq(s.userSanctions.id, id) });
    if (!x || x.liftedAt || (x.schoolId && x.schoolId !== ctx.school.id)) throw new UserError("Not found");
    if (ctx.rank < x.byRank) throw new Forbidden("Only someone at the same level as whoever applied this, or higher, can lift it.");
    if (!x.schoolId && !ctx.user.systemRole) throw new Forbidden("Only a System Admin can lift a platform-wide action.");
    await db.update(s.userSanctions).set({ liftedAt: new Date(), liftedBy: ctx.user.id }).where(eq(s.userSanctions.id, id));
    await audit(ctx, "user.sanction_lifted", "user", x.userId, { sanctionId: id, level: x.level });
    done(x.userId);
    return "Lifted.";
  });
}

export async function resetPassword(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("members.manage");
    refuseInSupportSession(ctx);
    const a = await authorityOver(ctx, uid().parse(fd.get("userId")));
    const pw = tempPassword();
    await setPassword(a.user.id, pw);
    // Any printed starting password no longer works, so it isn't kept for printing (C-EDU-052).
    await db.update(s.users).set({ mustChangePassword: true, failedLogins: 0, lockedUntil: null, startingPassword: null }).where(eq(s.users.id, a.user.id));
    await endSessions(a.user.id);
    await audit(ctx, "user.password_reset", "user", a.user.id);
    done(a.user.id);
    return `Temporary password for ${a.user.name}: ${pw}  Give it to them in person or by phone. They must choose a new one when they sign in, and they have been signed out everywhere.`;
  });
}

export async function userAction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("members.manage");
    refuseInSupportSession(ctx);
    const op = z.enum(["end_sessions", "unlock", "require_mfa", "unrequire_mfa", "reset_mfa"]).parse(fd.get("op"));
    const a = await authorityOver(ctx, uid().parse(fd.get("userId")));
    const id = a.user.id;
    if (op === "end_sessions") await endSessions(id);
    if (op === "unlock") {
      await db.update(s.users).set({ failedLogins: 0, lockedUntil: null, firstFailedAt: null }).where(eq(s.users.id, id));
      await db.update(s.twoFactors).set({ failedVerificationCount: 0, lockedUntil: null }).where(eq(s.twoFactors.userId, id));
    }
    if (op === "require_mfa" || op === "unrequire_mfa") await db.update(s.users).set({ mfaRequired: op === "require_mfa" }).where(eq(s.users.id, id));
    if (op === "reset_mfa") {
      await db.delete(s.twoFactors).where(eq(s.twoFactors.userId, id));
      await db.update(s.users).set({ twoFactorEnabled: false }).where(eq(s.users.id, id));
      await endSessions(id);
    }
    await audit(ctx, `user.${op}`, "user", id);
    done(id);
    return {
      end_sessions: "Signed out everywhere.", unlock: "Unlocked. They can try to sign in again.", require_mfa: "Two-step sign-in is now required. They will be asked to set it up next time.",
      unrequire_mfa: "Two-step sign-in is no longer required for this person (their school or role may still require it).", reset_mfa: "Two-step sign-in was reset. They have been signed out and can set it up again.",
    }[op];
  });
}

export async function changeEmail(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("members.manage");
    refuseInSupportSession(ctx);
    const a = await authorityOver(ctx, uid().parse(fd.get("userId")));
    const email = z.email("Enter a valid email").transform((x) => x.toLowerCase()).parse(fd.get("email"));
    // One login across schools: only change it if this school is the person's only school (otherwise a System Admin must).
    const all = await db.select({ schoolId: s.memberships.schoolId }).from(s.memberships).where(eq(s.memberships.userId, a.user.id));
    if (all.some((m) => m.schoolId !== ctx.school.id) && !a.sys) throw new Forbidden("This person also belongs to another school, so only EDUCOM support can change their email.");
    if (await db.query.users.findFirst({ where: eq(s.users.email, email) })) throw new UserError("Another account already uses that email.");
    await db.update(s.users).set({ email }).where(eq(s.users.id, a.user.id));
    await audit(ctx, "user.email_changed", "user", a.user.id, { from: a.user.email, to: email });
    done(a.user.id);
    return `Email changed to ${email}.`;
  });
}

export async function setSafeguardingLead(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("members.manage");
    const m = await db.query.memberships.findFirst({ where: and(eq(s.memberships.id, uid().parse(fd.get("membershipId"))), eq(s.memberships.schoolId, ctx.school.id)) });
    if (!m || !["staff", "hod"].includes(m.role)) throw new UserError("Only staff and HODs can be safeguarding leads.");
    const on = readField(fd, "on", flag);
    await db.update(s.memberships).set({ attributes: { ...m.attributes, safeguardingLead: on } }).where(eq(s.memberships.id, m.id));
    await audit(ctx, "user.safeguarding_lead", "membership", m.id, { on });
    done(m.userId);
    return on ? "Now a safeguarding lead: they receive alerts and can open cases." : "No longer a safeguarding lead.";
  });
}

