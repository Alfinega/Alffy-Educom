/* Break-glass, legal holds, recovery and erasure, and the school penalty ladder (C-EDU-055). Pure rules, tested in tests/safety-net.test.ts. */

export const SCHOOL_PENALTY: Record<number, string> = {
  1: "Warning", 2: "Restrict features", 3: "Read-only", 4: "Suspended (only school admins can sign in)", 5: "Terminated (admins can only export data)",
};
export const ERASE_DAYS = 30;
export const TERMINATION_EXPORT_DAYS = 30;
export const BREAK_GLASS_SESSION_MIN = 60;

type Pen = { level: number; features: string[]; reason: string; expiresAt?: Date | null; liftedAt?: Date | null };
export const livePenalties = <T extends Pen>(ps: T[], now = new Date()) => ps.filter((p) => !p.liftedAt && (!p.expiresAt || p.expiresAt > now));

/** What the school's standing penalties do, taken together. */
export function penaltyEffect(ps: Pen[], now = new Date()) {
  const live = livePenalties(ps, now);
  const top = live.reduce((m, p) => Math.max(m, p.level), 0);
  const worst = live.find((p) => p.level === top);
  return {
    level: top,
    featuresOff: [...new Set(live.filter((p) => p.level === 2).flatMap((p) => p.features))],
    readOnly: top >= 3 ? `This school is ${SCHOOL_PENALTY[top].split(" (")[0].toLowerCase()} by EDUCOM (read-only): ${worst!.reason}` : null,
    adminsOnly: top >= 4,
    warning: top === 1 ? worst!.reason : null,
  };
}

/** Recovering an erased record needs a second person: never the one who asked for the recovery. */
export function recoveryProblem(e: { status: string; recoveryRequestedBy: string | null; eraseAfter: Date }, approver: string, now = new Date()): string | null {
  if (e.status !== "recovery_requested") return "Nobody has asked to recover this record.";
  if (e.eraseAfter <= now) return "The 30 days have passed; the record can no longer be recovered.";
  if (e.recoveryRequestedBy === approver) return "Someone else must approve a recovery you asked for.";
  return null;
}

/** Whether the break-glass window is open: BREAK_GLASS_UNTIL set to a time in the future, at most a day ahead. */
export function breakGlassOpen(until: string | undefined, now = new Date()) {
  if (!until) return false;
  const t = new Date(until);
  return !Number.isNaN(t.getTime()) && t > now && t.getTime() - now.getTime() <= 24 * 3_600_000;
}

/** A student's personal fields, emptied by erasure. Money and results stay, under "Erased student", because the law asks schools to keep accounts. */
export const ERASED_NAME = { firstName: "Erased", lastName: "student" };
