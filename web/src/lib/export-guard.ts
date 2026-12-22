import "server-only";
import { and, eq, gt, inArray, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { audit } from "./audit";
import { exportAllowed, exportCap, PERSONAL_EXPORTS, recordCap, recordsAllowed } from "./export-cap";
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

/**
 * The records-per-hour cap (C-EDU-033, spec 6.2). Call it with the number of personal records about to leave EDUCOM, before
 * sending them. Within the cap the records are counted and null comes back; over it the refusal is audited, the school's
 * admins are told, and the message to show comes back. API calls are counted per key, people per account. EDUCOM System
 * Masters and Admins are not capped.
 */
export async function recordCapRefusal(ctx: Ctx, source: string, records: number, keyId: string | null = null): Promise<string | null> {
  if (records <= 0 || ctx.user.systemRole === "system_master" || ctx.user.systemRole === "system_admin") return null;
  const cap = recordCap(ctx.school.settings.privacy?.recordsPerHour);
  const since = new Date(Date.now() - 3_600_000);
  const [{ n }] = await db.select({ n: sql<number>`coalesce(sum(${s.recordReads.records}), 0)::int` }).from(s.recordReads)
    .where(and(keyId ? eq(s.recordReads.keyId, keyId) : eq(s.recordReads.userId, ctx.user.id), gt(s.recordReads.createdAt, since)));
  if (recordsAllowed(n, records, cap)) {
    await db.insert(s.recordReads).values({ schoolId: ctx.school.id, userId: ctx.user.id, keyId, source, records });
    return null;
  }
  await audit(ctx, "export.refused", keyId ? "api_key" : "user", keyId ?? ctx.user.id, { kind: "records", source, records, done: n, cap });
  await notifyMany(await schoolPeople(ctx.school.id, ["institution_admin"]), {
    kind: "security", title: `Record limit reached: ${ctx.user.name}${keyId ? " (API key)" : ""}`,
    body: `${n} personal records in the last hour (limit ${cap}); a request for ${records} more was refused.`, href: "/audit",
  }, { except: ctx.user.id, skipIfUnreadSameHref: true });
  return `That would take more than ${cap} personal records out of EDUCOM in an hour (${n} so far). Try again later, or ask your school admin to raise the limit.`;
}
