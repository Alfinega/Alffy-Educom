import "server-only";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { screen, type Category } from "./content-filter";
import { UserError } from "./errors";
import { send } from "./messaging";
import { audit } from "./audit";
import type { Ctx } from "./auth";

/**
 * Run user-written text through the content filter with the school's (stricter-only) policy.
 * Blocks throw a readable error, masks return the cleaned text, and anything worrying opens a safeguarding case.
 */
export async function moderate(ctx: Ctx, context: string, text: string, opts: { minor?: boolean; studentId?: string | null } = {}): Promise<string> {
  const sec = ctx.school.settings.security;
  const r = screen(text, { strict: sec?.filterStrict, extraWords: sec?.filterExtraWords, minor: opts.minor });
  if (r.action !== "allow" || r.flag) {
    await db.insert(s.moderationEvents).values({
      schoolId: ctx.school.id, userId: ctx.user.id, context, action: r.action === "allow" ? "flag" : r.action, categories: r.categories, excerpt: text.slice(0, 500),
    });
  }
  if (r.flag) {
    await openCase(ctx, {
      studentId: opts.studentId ?? null, source: "filter", category: r.flag.category, severity: r.flag.severity,
      summary: `The content filter caught possible ${label(r.flag.category)} in a ${context} by ${ctx.user.name}: “${text.slice(0, 300)}”`,
    });
  }
  if (r.action === "block") throw new UserError(r.reason!);
  return r.text;
}

const label = (c: Category) => ({ grooming: "grooming", self_harm: "self-harm", threat: "threat", bullying: "bullying" } as Record<string, string>)[c] ?? c;

/** Opens a case and alerts the school admins and safeguarding leads straight away. */
export async function openCase(
  ctx: Ctx,
  c: { studentId: string | null; source: "staff" | "report" | "filter"; category: string; severity: "urgent" | "high" | "normal"; summary: string },
) {
  const [row] = await db.insert(s.safeguardingCases).values({ schoolId: ctx.school.id, ...c, raisedBy: c.source === "filter" ? null : ctx.user.id }).returning();
  await audit(ctx, "safeguarding.opened", "safeguarding_case", row.id, { source: c.source, severity: c.severity, category: c.category });
  const leads = await db.select({ email: s.users.email, phone: s.users.phone }).from(s.memberships).innerJoin(s.users, eq(s.users.id, s.memberships.userId))
    .where(and(eq(s.memberships.schoolId, ctx.school.id), or(eq(s.memberships.role, "institution_admin"), sql`(${s.memberships.attributes}->>'safeguardingLead')::boolean is true`)));
  // The alert says only that a case exists, never its content: details stay inside EDUCOM.
  const body = `${ctx.school.name}: a ${c.severity} safeguarding concern has been raised on EDUCOM. Please open Safeguarding now.`;
  const msgs = leads.flatMap((l) => [
    { channel: "email" as const, to: l.email, subject: "Safeguarding concern raised", body, kind: "safeguarding" },
    ...(c.severity === "urgent" && l.phone ? [{ channel: "sms" as const, to: l.phone, body, kind: "safeguarding" }] : []),
  ]);
  // Email and SMS separately: a switched-off channel or no SMS credits must never stop the case or the other alert.
  for (const ch of ["email", "sms"] as const) {
    try { await send(ctx.school.id, msgs.filter((m) => m.channel === ch)); } catch { /* recorded in the case either way */ }
  }
  return row;
}

/** Leads for a school (for assignment lists). */
export async function safeguardingLeads(schoolId: string) {
  return db.selectDistinct({ id: s.users.id, name: s.users.name }).from(s.memberships).innerJoin(s.users, eq(s.users.id, s.memberships.userId))
    .where(and(eq(s.memberships.schoolId, schoolId), isNull(s.users.deletedAt), or(eq(s.memberships.role, "institution_admin"), sql`(${s.memberships.attributes}->>'safeguardingLead')::boolean is true`)));
}
