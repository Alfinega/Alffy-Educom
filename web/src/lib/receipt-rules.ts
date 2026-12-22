/* Fee receipts. Pure functions, unit-tested without a database. */

/** Paper the receipt is laid out for (C-EDU-046): A4, A5 (half a sheet) or an 80 mm till-roll printer. */
export const PAPERS = ["a4", "a5", "thermal"] as const;
export type Paper = (typeof PAPERS)[number];
export const PAPER_LABEL: Record<Paper, string> = { a4: "A4 sheet", a5: "A5 (half a sheet)", thermal: "80 mm receipt printer" };

export type ReceiptSettings = {
  header: string; footer: string; showBalance: boolean; showLines: boolean;
  /** C-EDU-046. Missing on older settings = the defaults below. */
  paper: Paper; showColour: boolean; showSignature: boolean; showRecordedBy: boolean; showCheckCode: boolean;
};

export const DEFAULT_RECEIPT: ReceiptSettings = {
  header: "", footer: "Thank you. Keep this receipt as proof of payment.", showBalance: true, showLines: true,
  paper: "a4", showColour: true, showSignature: false, showRecordedBy: true, showCheckCode: true,
};

export function receiptSettings(stored?: Partial<ReceiptSettings> | null): ReceiptSettings {
  const r = { ...DEFAULT_RECEIPT, ...(stored ?? {}) };
  return { ...r, paper: (PAPERS as readonly string[]).includes(r.paper) ? r.paper : "a4" };
}

/** "E. N." for Esther Nakato: enough for the payer to recognise, without naming the learner to whoever holds the code. */
export const initials = (first: string, last: string) => [first, last].map((n) => n.trim().charAt(0).toUpperCase()).filter(Boolean).map((c) => `${c}.`).join(" ");

/** Receipt prefix: 2 to 8 capitals, digits or dashes, starting with a letter. Applies to receipts issued after the change. */
export function cleanPrefix(raw: string): string | null {
  const v = raw.trim().toUpperCase();
  return /^[A-Z][A-Z0-9-]{1,7}$/.test(v) ? v : null;
}

type Pay = { id: string; amount: number; status: string; clearedAt: Date | null; receiptNo: string | null };

/**
 * What a receipt shows: paid on this invoice up to and including this receipt, and the balance left then.
 * Later payments don't change an old receipt, so a reprint always shows the same figures.
 */
export function receiptTotals(invoice: { amount: number; discount: number }, payments: Pay[], paymentId: string) {
  const cleared = payments.filter((p) => p.status === "cleared" && p.clearedAt)
    .sort((a, b) => a.clearedAt!.getTime() - b.clearedAt!.getTime() || (a.receiptNo ?? "").localeCompare(b.receiptNo ?? ""));
  const at = cleared.findIndex((p) => p.id === paymentId);
  if (at < 0) return null;
  const due = invoice.amount - invoice.discount;
  const paidToDate = cleared.slice(0, at + 1).reduce((n, p) => n + p.amount, 0);
  return { due, paidToDate, balance: Math.max(0, due - paidToDate), overpaid: Math.max(0, paidToDate - due) };
}
