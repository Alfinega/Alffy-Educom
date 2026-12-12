import "server-only";
import { and, eq } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { db, schema as s } from "@/db";
import { Forbidden, type Ctx } from "./auth";
import { UserError } from "./errors";
import { rankOf } from "./rbac";

/**
 * Who may act on whom (decision 8, level 4): only someone of higher rank, in the same school.
 * Institution Admins act on their school's users; an HOD can warn or restrict (strikes 1–2) staff in their own department and students;
 * System Admins act on anyone; only a System Master can act on a System Master.
 */
export async function authorityOver(ctx: Ctx, userId: string, opts: { level?: number } = {}) {
  const user = await db.query.users.findFirst({ where: eq(s.users.id, userId) });
  if (!user || user.deletedAt) throw new UserError("User not found");
  const here = await db.select().from(s.memberships).where(and(eq(s.memberships.userId, userId), eq(s.memberships.schoolId, ctx.school.id)));
  const sys = ctx.user.systemRole === "system_master" || ctx.user.systemRole === "system_admin";
  if (!here.length && !sys) throw new UserError("That person isn't a member of this school");
  if (user.id === ctx.user.id) throw new Forbidden("You can't do this to your own account.");
  const targetRank = rankOf(here, user.systemRole);
  const masterOnMaster = ctx.user.systemRole === "system_master" && user.systemRole === "system_master";
  if (ctx.rank <= targetRank && !masterOnMaster) throw new Forbidden("You can't act on someone at your level or above.");
  const isAdmin = sys || ctx.memberships.some((m) => m.role === "institution_admin");
  if (!isAdmin) {
    // HOD discipline only
    if (!ctx.perms.has("users.discipline")) throw new Forbidden();
    if (opts.level == null || opts.level > 2) throw new Forbidden("An HOD can give warnings and restrictions (strikes 1–2) only.");
    const myDepts = new Set(ctx.memberships.filter((m) => m.role === "hod").map((m) => m.department));
    const inScope = here.every((m) => m.role === "student" || (m.role === "staff" && myDepts.has(m.department)));
    if (!inScope) throw new Forbidden("An HOD can act only on staff in their own department and on students.");
  }
  return { user, here, targetRank, isAdmin, sys };
}

/** A readable temporary password, e.g. "Kafu-7mqe-Rw3p". */
export function tempPassword(): string {
  const abc = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const b = randomBytes(12);
  const s = Array.from(b, (x) => abc[x % abc.length]).join("");
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}
