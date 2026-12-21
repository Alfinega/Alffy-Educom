import "server-only";
import { and, eq, gt, inArray, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { audit } from "./audit";
import { exportAllowed, exportCap, PERSONAL_EXPORTS } from "./export-cap";
import { notifyMany, schoolPeople } from "./notify-events";

/**
 * Checks the daily cap on personal-data downloads for this person (C-EDU-030). Over the cap, the refusal is audited and the
 * school's admins are told, and the caller answers 429. EDUCOM System Masters and Admins are not capped.
 */
export async function exportCapRefusal(ctx: Ctx, kind: (typeof PERSONAL_EXPORTS)[number]): Promise<Response | null> {
  if (ctx.user.systemRole === "system_master" || ctx.user.systemRole === "system_admin") return null;
  const cap = exportCap(ctx.school.settings.privacy?.exportsPerDay);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.auditLogs)
    .where(and(eq(s.auditLogs.userId, ctx.user.id), inArray(s.auditLogs.action, [...PERSONAL_EXPORTS]), gt(s.auditLogs.createdAt, new Date(Date.now() - 86_400_000))));
  if (exportAllowed(n, cap)) return null;
  await audit(ctx, "export.refused", "user", ctx.user.id, { kind, done: n, cap });
  await notifyMany(await schoolPeople(ctx.school.id, ["institution_admin"]), {
    kind: "security", title: `Download limit reached: ${ctx.user.name}`, body: `${n} personal-data downloads in 24 hours (limit ${cap}). The next one was refused.`, href: "/audit",
  }, { except: ctx.user.id, skipIfUnreadSameHref: true });
  return new Response(`You've reached the limit of ${cap} downloads with personal data in 24 hours. Ask your school admin if you need more.`, { status: 429 });
}
