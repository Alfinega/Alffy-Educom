/* Financial statements, debtors and reconciliation (C-EDU-044): pure rules, tested without a database. */

export const AGE_BUCKETS = ["Not yet due", "1 to 30 days late", "31 to 60 days late", "61 to 90 days late", "Over 90 days late"] as const;
export type AgeBucket = (typeof AGE_BUCKETS)[number];

const days = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** How late an amount is, from its due date to today (both YYYY-MM-DD). */
export function ageBucket(dueOn: string, today: string): AgeBucket {
  const late = days(dueOn, today);
  if (late <= 0) return AGE_BUCKETS[0];
  if (late <= 30) return AGE_BUCKETS[1];
  if (late <= 60) return AGE_BUCKETS[2];
  if (late <= 90) return AGE_BUCKETS[3];
  return AGE_BUCKETS[4];
}

export type StatementLine = { line: number; date: string; amount: number; text: string };
export type BookPayment = { id: string; receiptNo: string | null; providerRef: string | null; amount: number; day: string; method: string };

/**
 * Matches a bank or mobile money statement against cleared payments. A line matches a payment when its text holds the
 * payment's transaction reference or receipt number; otherwise when exactly one unmatched payment has the same amount
 * within 3 days. Each payment matches at most one line.
 */
export function reconcile(lines: StatementLine[], payments: BookPayment[]) {
  const used = new Set<string>();
  const matched: { line: StatementLine; payment: BookPayment; how: "reference" | "amount and date" }[] = [];
  const left: StatementLine[] = [];
  const norm = (v: string) => v.toUpperCase().replace(/\s+/g, "");
  for (const l of lines) {
    const t = norm(l.text);
    const byRef = payments.find((p) => !used.has(p.id) && [p.providerRef, p.receiptNo].some((r) => r && r.length >= 5 && t.includes(norm(r))));
    if (byRef) { used.add(byRef.id); matched.push({ line: l, payment: byRef, how: "reference" }); continue; }
    left.push(l);
  }
  const unmatched: StatementLine[] = [];
  for (const l of left) {
    const near = payments.filter((p) => !used.has(p.id) && p.amount === l.amount && Math.abs(days(p.day, l.date)) <= 3);
    if (near.length === 1) { used.add(near[0].id); matched.push({ line: l, payment: near[0], how: "amount and date" }); }
    else unmatched.push(l);
  }
  const missing = payments.filter((p) => !used.has(p.id));
  const sum = (xs: { amount: number }[]) => xs.reduce((a, x) => a + x.amount, 0);
  return { matched, unmatched, missing, totals: { statement: sum(lines), book: sum(payments), matched: sum(matched.map((m) => m.line)) } };
}

/** Reads statement rows (header row first) into lines: finds the date, amount and description columns by name. Money paid out (negative) is left out. */
export function statementLines(rows: string[][]): { lines: StatementLine[]; problem: string | null } {
  if (rows.length < 2) return { lines: [], problem: "The file has no rows under the header." };
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const find = (...names: string[]) => head.findIndex((h) => names.some((n) => h.includes(n)));
  const d = find("date", "time"), a = find("amount", "credit", "paid in", "deposit"), t = find("description", "details", "narrative", "reference", "ref", "memo");
  if (d < 0 || a < 0) return { lines: [], problem: "Couldn't find a date column and an amount column. Name them Date and Amount." };
  const lines: StatementLine[] = [];
  rows.slice(1).forEach((r, i) => {
    const amount = Math.round(Number(String(r[a] ?? "").replace(/[^0-9.-]/g, "")));
    const date = toDay(String(r[d] ?? ""));
    if (!date || !Number.isFinite(amount) || amount <= 0) return;
    lines.push({ line: i + 2, date, amount, text: t >= 0 ? String(r[t] ?? "") : rows[0].map((_, j) => r[j]).join(" ") });
  });
  return { lines, problem: lines.length ? null : "No money-in lines with a date and an amount were found." };
}

function toDay(v: string): string | null {
  const s = v.trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; // day first, as in Uganda
  return null;
}
