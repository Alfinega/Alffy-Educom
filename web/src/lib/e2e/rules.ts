/* Encrypted chat access rules (D-EDU-029). Pure, unit-tested. */

/** An approved request is open until its end time; pending, rejected and ended ones never are. */
export function accessOpen(r: { status: string; endsAt: Date | null }, now: Date) {
  return r.status === "approved" && !!r.endsAt && r.endsAt > now;
}

/** The second approver must be a different person from the one who asked. */
export function canApproveAccess(r: { requestedBy: string; status: string }, userId: string) {
  return r.status === "pending" && r.requestedBy !== userId;
}

/** Which members still need a copy of a key version: they have a key, and no copy for their current key exists. */
export function missingCopies<M extends { userId: string; fingerprint: string | null }>(
  version: number,
  members: M[],
  index: { version: number; userId: string | null; fingerprint: string }[],
  safeguardingFingerprint: string | null,
) {
  const have = index.filter((w) => w.version === version);
  const people = members.filter((m) => m.fingerprint && !have.some((w) => w.userId === m.userId && w.fingerprint === m.fingerprint));
  const safeguarding = !!safeguardingFingerprint && !have.some((w) => w.userId === null && w.fingerprint === safeguardingFingerprint);
  return { people, safeguarding };
}

/** accessOpen at this moment (kept out of render code). */
export const openNow = (r: { status: string; endsAt: Date | null }) => accessOpen(r, new Date());
