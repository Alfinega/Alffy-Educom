import { createHash } from "node:crypto";

/* Exam safeguards (spec 5.9), kept as pure functions so they can be tested without a database. */

export type ExamTiming = { opensAt: Date; closesAt: Date; durationMin: number; graceMin: number };
export type AttemptTiming = { startedAt: Date; extraMin: number; lastSeenAt: Date | null; submittedAt: Date | null };

/** When this student's time runs out: their own clock, never past closing time, plus any extra time granted. */
export function deadline(e: ExamTiming, a: Pick<AttemptTiming, "startedAt" | "extraMin">): Date {
  const own = a.startedAt.getTime() + e.durationMin * 60_000;
  return new Date(Math.min(own, e.closesAt.getTime()) + a.extraMin * 60_000);
}

export type Window = "not_open" | "open" | "closed";
export const windowOf = (e: ExamTiming, now = new Date()): Window => now < e.opensAt ? "not_open" : now > e.closesAt ? "closed" : "open";

const NETWORK_SLACK_MS = 30_000;

/**
 * May a save be accepted now? Before the deadline, yes. After it, only if the student dropped off
 * (not seen for a minute before time ran out) and comes back within the grace period with what their device kept.
 */
export function acceptsSave(e: ExamTiming, a: AttemptTiming, now = new Date()): boolean {
  if (a.submittedAt) return false;
  const d = deadline(e, a).getTime();
  if (now.getTime() <= d + NETWORK_SLACK_MS) return true;
  const disconnected = !a.lastSeenAt || a.lastSeenAt.getTime() < d - 60_000;
  return disconnected && now.getTime() <= d + e.graceMin * 60_000;
}

/** Past every allowance: the attempt is submitted with what was last saved. */
export function overdue(e: ExamTiming, a: AttemptTiming, now = new Date()): boolean {
  return !a.submittedAt && !acceptsSave(e, a, now);
}

/** A stable per-student shuffle, so a reload shows the same order. */
export function shuffled<T extends { id: string }>(items: T[], seed: string): T[] {
  const key = (id: string) => createHash("sha256").update(seed + id).digest("hex");
  return [...items].sort((a, b) => (key(a.id) < key(b.id) ? -1 : 1));
}

export type Q = { id: string; kind: string; answer: string | null; marks: number };

/** Multiple-choice marks. Short answers are marked by the teacher. */
export function autoScore(questions: Q[], answers: Record<string, string>): number {
  return questions.filter((q) => q.kind === "mcq" && q.answer != null && answers[q.id] === q.answer).reduce((t, q) => t + q.marks, 0);
}

export const totalMarks = (questions: Q[]) => questions.reduce((t, q) => t + q.marks, 0);

/** Final score once every short answer has a mark; null while marking is unfinished. */
export function finalScore(questions: Q[], answers: Record<string, string>, manual: Record<string, number>): number | null {
  const short = questions.filter((q) => q.kind === "short");
  if (short.some((q) => manual[q.id] == null)) return null;
  return autoScore(questions, answers) + short.reduce((t, q) => t + Math.min(q.marks, Math.max(0, manual[q.id] ?? 0)), 0);
}

/**
 * Minutes an outage took out of an attempt: the overlap between the outage and the time the student had,
 * from starting until their deadline (computed without this outage's credit), rounded up. 0 when they don't overlap.
 */
export function outageMinutes(attemptStart: Date, deadlineAt: Date, outage: { startedAt: Date; endedAt: Date }): number {
  const from = Math.max(attemptStart.getTime(), outage.startedAt.getTime());
  const to = Math.min(deadlineAt.getTime(), outage.endedAt.getTime());
  return to > from ? Math.ceil((to - from) / 60_000) : 0;
}

/** An attempt that the system submitted during the outage (or within its grace after) is reopened. Student submissions never are. */
export function reopensAfterOutage(a: { submittedAt: Date | null; autoSubmitted: boolean }, outage: { startedAt: Date; endedAt: Date }, graceMin: number): boolean {
  if (!a.submittedAt || !a.autoSubmitted) return false;
  const t = a.submittedAt.getTime();
  return t >= outage.startedAt.getTime() && t <= outage.endedAt.getTime() + graceMin * 60_000;
}
