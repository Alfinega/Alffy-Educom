import "server-only";
import { and, eq, isNull, lt, not, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { audit } from "./audit";
import { billingTick } from "./billing";
import { finalizeOverdue } from "./exam-store";
import { runSettlement } from "./fees";
import { sweepImpersonations } from "./impersonation";
import { sweepMarket } from "./market";
import { isSealed, sealId } from "./pii";
import { reconcilePending } from "./payment-results";

/* The daily jobs (R-002): work that used to happen only when someone opened a page. Each job is independent, so one failing
   doesn't stop the others; the summary says which failed. Every job is safe to run twice. */

const SYSTEM = { user: { id: "" }, school: null } as const;

export type JobResult = { job: string; ok: boolean; detail: string };

async function run(job: string, fn: () => Promise<string>): Promise<JobResult> {
  try { return { job, ok: true, detail: await fn() }; } catch (e) {
    console.error(JSON.stringify({ educom: "job_failed", job, error: e instanceof Error ? e.message : String(e) }));
    return { job, ok: false, detail: "failed (see logs)" };
  }
}

export async function runDailyJobs(now = new Date()): Promise<JobResult[]> {
  const schools = await db.select({ id: s.schools.id }).from(s.schools);
  const results: JobResult[] = [];
  results.push(await run("billing", async () => {
    const r = await billingTick(SYSTEM);
    return `${r.invoiced} invoices issued, ${r.changed.length} schools changed status`;
  }));
  results.push(await run("marketplace", async () => {
    let n = 0;
    for (const sc of schools) n += await sweepMarket(sc.id, now);
    return `${n} purchases confirmed or refunded on time-out`;
  }));
  results.push(await run("exams", async () => {
    const open = await db.selectDistinct({ id: s.examAttempts.examId }).from(s.examAttempts).innerJoin(s.exams, eq(s.exams.id, s.examAttempts.examId))
      .where(and(isNull(s.examAttempts.submittedAt), lt(s.exams.closesAt, now)));
    for (const e of open) await finalizeOverdue(e.id);
    return `${open.length} closed exams had attempts checked`;
  }));
  results.push(await run("settlements", async () => {
    let n = 0;
    for (const sc of schools) if (await runSettlement({ user: { id: "" }, school: { id: sc.id } }, now)) n++;
    return `${n} schools had a payout scheduled`;
  }));
  results.push(await run("mobile_money", async () => {
    const r = await reconcilePending(now);
    return `checked with the providers: ${r.cleared} cleared, ${r.failed} failed, ${r.pending} still pending, ${r.amount_mismatch} with a different amount (left for staff)`;
  }));
  results.push(await run("support_sign_in", async () => { await sweepImpersonations(); return "expired requests and sessions closed"; }));
  results.push(await run("seal_ids", async () => {
    const plain = await db.select({ id: s.students.id, v: s.students.nationalId }).from(s.students)
      .where(and(sql`${s.students.nationalId} is not null`, not(sql`${s.students.nationalId} like 'k1.%'`))).limit(5000);
    for (const r of plain) if (r.v && !isSealed(r.v)) await db.update(s.students).set({ nationalId: sealId(r.v) }).where(eq(s.students.id, r.id));
    return `${plain.length} national ID numbers encrypted`;
  }));
  await audit(SYSTEM, "jobs.daily", "platform", null, { results });
  return results;
}
