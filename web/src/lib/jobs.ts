import "server-only";
import { sweepRecordings } from "./lesson-recordings";
import { platformSwitch } from "./recording-rules";
import { and, eq, gte, isNull, lt, lte, ne, not, or, sql } from "drizzle-orm";
import { dropOldLinks } from "./office/links";
import { db, schema as s } from "@/db";
import { audit } from "./audit";
import { billingTick } from "./billing";
import { finalizeOverdue } from "./exam-store";
import { runSettlement } from "./fees";
import { sweepImpersonations } from "./impersonation";
import { sweepMarket } from "./market";
import { healthIsSealed, isSealed, sealHealth, sealId } from "./pii";
import { reconcilePending } from "./payment-results";
import { addDays, fromKampala, kampalaDay, kampalaTime, occurrences } from "./events";
import { notifyEvent } from "./school-events";
import { notifyMany, schoolPeople } from "./notify-events";
import { dueReminders, unebSettings } from "./uneb-pack";
import { runAmlChecks } from "./aml";
import { backfillStudentLogins } from "./student-logins";
import { runErasures } from "./safety-net";
import { runDue } from "./webhooks";
import { pruneDoneTodos } from "./todos";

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
  results.push(await run("aml_checks", async () => {
    const r = await runAmlChecks(now);
    return `${r.checked} payments and top-ups checked, ${r.added} new money-laundering alerts`;
  }));
  results.push(await run("webhooks", async () => {
    // Retries for webhook sends that failed earlier (C-EDU-057).
    const r = await runDue({ limit: 500 });
    return `${r.delivered} webhooks delivered, ${r.retry} to retry, ${r.failed} given up`;
  }));
  results.push(await run("erasures", async () => {
    // Students whose 30-day recovery window has passed lose their personal data, unless a legal hold stands (C-EDU-055).
    const r = await runErasures(now);
    return `${r.erased} students' personal data erased, ${r.held} waiting on a legal hold`;
  }));
  results.push(await run("student_logins", async () => {
    // Every student has a login (C-EDU-052): students added before that change, or by a path that missed it, get one here.
    let n = 0;
    for (const sc of schools) n += await backfillStudentLogins(sc.id);
    return `${n} students given a login`;
  }));
  results.push(await run("linked_accounts", async () => `${await dropOldLinks(now)} linked accounts unused for six months dropped`));
  // Recorded lessons past their last day (C-EDU-125). Runs while there is storage for them, even with recording switched off again.
  if (platformSwitch(process.env).store) results.push(await run("recordings", async () => `${await sweepRecordings(now)} recorded lessons deleted on their last day`));
  results.push(await run("todos", async () => `${await pruneDoneTodos()} ticked-off to-dos older than 30 days cleared`));
  results.push(await run("event_reminders", async () => {
    // Runs at midnight Kampala time, so "tomorrow" gives people a day's notice. One reminder per event day (event_reminders).
    const day = addDays(kampalaDay(now), 1);
    const due = await db.select().from(s.schoolEvents).where(and(isNull(s.schoolEvents.cancelledAt), lte(s.schoolEvents.startsAt, fromKampala(addDays(day, 1))),
      or(ne(s.schoolEvents.repeat, "none"), gte(s.schoolEvents.startsAt, fromKampala(day)))));
    let n = 0;
    for (const ev of due) {
      if (!occurrences(ev, day, day).length) continue;
      const [fresh] = await db.insert(s.eventReminders).values({ eventId: ev.id, day }).onConflictDoNothing().returning();
      if (!fresh) continue;
      await notifyEvent(ev, `Tomorrow: ${ev.title}`, `${ev.allDay ? "All day" : kampalaTime(ev.startsAt)}${ev.location ? ` · ${ev.location}` : ""}`);
      n++;
    }
    return `${n} event reminders sent for ${day}`;
  }));
  results.push(await run("uneb_deadlines", async () => {
    // Runs at midnight Kampala time: admins hear two weeks, one week and one day before each UNEB deadline (C-EDU-025).
    const today = kampalaDay(now);
    const withUneb = await db.select({ id: s.schools.id, settings: s.schools.settings }).from(s.schools).where(sql`${s.schools.settings} ? 'uneb'`);
    let n = 0;
    for (const sc of withUneb) {
      const due = dueReminders(unebSettings(sc.settings.uneb).deadlines, today);
      if (!due.length) continue;
      const admins = await schoolPeople(sc.id, ["institution_admin"]);
      for (const d of due) {
        await notifyMany(admins, { kind: "school", topic: "results", title: `UNEB deadline in ${d.daysLeft} day${d.daysLeft === 1 ? "" : "s"}: ${d.label}`, body: `Due ${d.date}. Check the UNEB pack for candidates with missing scores.`, href: "/gradebook/uneb-pack" });
        n++;
      }
    }
    return `${n} UNEB deadline reminders sent`;
  }));
  results.push(await run("support_sign_in", async () => { await sweepImpersonations(); return "expired requests and sessions closed"; }));
  results.push(await run("seal_ids", async () => {
    const plain = await db.select({ id: s.students.id, v: s.students.nationalId }).from(s.students)
      .where(and(sql`${s.students.nationalId} is not null`, not(sql`${s.students.nationalId} like 'k1.%'`))).limit(5000);
    for (const r of plain) if (r.v && !isSealed(r.v)) await db.update(s.students).set({ nationalId: sealId(r.v) }).where(eq(s.students.id, r.id));
    return `${plain.length} national ID numbers encrypted`;
  }));
  results.push(await run("seal_health", async () => {
    // Medical records saved before C-EDU-034 are plain; seal them (D-EDU-076).
    const rows = await db.select({ id: s.students.id, h: s.students.health }).from(s.students)
      .where(and(sql`${s.students.health} <> '{}'::jsonb`, sql`not (${s.students.health} ? '_sealed')`)).limit(5000);
    for (const r of rows) if (!healthIsSealed(r.h)) await db.update(s.students).set({ health: sealHealth(r.h) }).where(eq(s.students.id, r.id));
    return `${rows.length} medical records encrypted`;
  }));
  await audit(SYSTEM, "jobs.daily", "platform", null, { results });
  return results;
}
