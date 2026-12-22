/* Billing cycles (C-EDU-043): monthly parts within a term, and what is due when. Pure, tested without a database. */

export type Part = { seq: number; dueOn: string; amount: number };

const addMonths = (day: string, n: number) => {
  const [y, m, d] = day.split("-").map(Number);
  const t = y * 12 + (m - 1) + n;
  const yy = Math.floor(t / 12), mm = (t % 12) + 1;
  const last = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  return `${yy}-${String(mm).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
};

/** Monthly parts from the first due date, one per month up to the term's last month (2 to 4 parts), split evenly with any remainder on the last. */
export function monthlyParts(amount: number, firstDue: string, termEnds: string): Part[] {
  if (amount <= 0) return [];
  const span = (Number(termEnds.slice(0, 4)) * 12 + Number(termEnds.slice(5, 7))) - (Number(firstDue.slice(0, 4)) * 12 + Number(firstDue.slice(5, 7))) + 1;
  const n = Math.max(2, Math.min(4, span));
  const each = Math.floor(amount / n);
  return Array.from({ length: n }, (_, i) => ({ seq: i + 1, dueOn: addMonths(firstDue, i), amount: i === n - 1 ? amount - each * (n - 1) : each }));
}

/** Each part with what has been paid towards it (payments go to the earliest part first), and whether it is late. */
export function partsState(parts: Part[], paid: number, today: string) {
  let left = paid;
  return parts.map((p) => {
    const got = Math.min(p.amount, Math.max(0, left));
    left -= got;
    return { ...p, paid: got, owed: p.amount - got, late: p.amount - got > 0 && p.dueOn < today };
  });
}

/** The next part still owed, if any. */
export const nextPart = (state: ReturnType<typeof partsState>) => state.find((p) => p.owed > 0) ?? null;
