/* School subscriptions (spec 4.4, the five priced tiers the owner chose on 19 Dec 2026). Pure, unit-tested. */

export type PlanLimits = { maxStudents: number | null; maxStaff: number | null };
export type SubStatus = "trialing" | "active" | "past_due" | "suspended" | "cancelled";
export type Cycle = "monthly" | "annual";

/** Days after an invoice falls due before the school becomes past due, and then suspended (read-only). */
export const GRACE_DAYS = 7;
export const SUSPEND_AFTER_DAYS = 21;

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => iso(Date.parse(d) + n * DAY);

/** The period after one that ends on `end`: starts the next day and runs a month or a year (same day-of-month, clamped). */
export function nextPeriod(end: string, cycle: Cycle): { start: string; end: string } {
  const start = addDays(end, 1);
  const [y, m, d] = start.split("-").map(Number);
  const months = cycle === "annual" ? 12 : 1;
  const ty = y + Math.floor((m - 1 + months) / 12), tm = ((m - 1 + months) % 12) + 1;
  const last = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  const until = iso(Date.UTC(ty, tm - 1, Math.min(d, last)) - DAY);
  return { start, end: until };
}

/** First period from a start date. */
export function firstPeriod(start: string, cycle: Cycle) {
  return nextPeriod(addDays(start, -1), cycle);
}

/** Price for one period: annual is ten months' price (two months free), as is usual for school SaaS. Custom (null) stays null. */
export function periodPrice(monthlyUgx: number | null, cycle: Cycle): number | null {
  if (monthlyUgx === null) return null;
  return cycle === "annual" ? monthlyUgx * 10 : monthlyUgx;
}

/** Whether adding `adding` more people stays within the plan. null limit = unlimited. */
export function limitProblem(kind: "students" | "staff", current: number, adding: number, limits: PlanLimits, planName: string): string | null {
  const max = kind === "students" ? limits.maxStudents : limits.maxStaff;
  if (max === null || current + adding <= max) return null;
  return `The ${planName} plan allows ${max} ${kind === "students" ? "active students" : "staff"}; this would make ${current + adding}. Ask EDUCOM to move the school to a bigger plan.`;
}

/**
 * Where a subscription should be today.
 * - On the Trial plan: free until trialEndsOn (null = open-ended pilot), then "past due" (pick a plan), and suspended
 *   SUSPEND_AFTER_DAYS after the trial ended.
 * - On a paid plan: an unpaid invoice past its due date makes it past due after GRACE_DAYS and suspended after
 *   SUSPEND_AFTER_DAYS; with nothing overdue it is active.
 * - Cancelled stays cancelled.
 */
export function statusOn(today: string, sub: { status: SubStatus; trialEndsOn: string | null; onTrialPlan: boolean }, oldestUnpaidDue: string | null): SubStatus {
  if (sub.status === "cancelled") return "cancelled";
  if (sub.onTrialPlan) {
    if (!sub.trialEndsOn || today <= sub.trialEndsOn) return "trialing";
    return today > addDays(sub.trialEndsOn, SUSPEND_AFTER_DAYS) ? "suspended" : "past_due";
  }
  if (oldestUnpaidDue) {
    if (today > addDays(oldestUnpaidDue, SUSPEND_AFTER_DAYS)) return "suspended";
    if (today > addDays(oldestUnpaidDue, GRACE_DAYS)) return "past_due";
  }
  return "active";
}

/** Invoice numbers for EDUCOM's own invoices to schools: EDU-YYYY-000123. */
export const platformInvoiceNo = (year: number, seq: number) => `EDU-${year}-${String(seq).padStart(6, "0")}`;

export const STATUS_LABEL: Record<SubStatus, string> = {
  trialing: "Free trial", active: "Active", past_due: "Payment overdue", suspended: "Suspended (read-only)", cancelled: "Cancelled",
};
