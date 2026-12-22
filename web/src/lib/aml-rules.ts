/* Money-laundering monitoring (C-EDU-049). Pure rules over cleared money coming in; no database here.
   The thresholds are EDUCOM's own settings (System Master); they are prompts for a person to look, not legal findings.
   Reporting to Uganda's Financial Intelligence Authority is done by EDUCOM staff outside the app and recorded here. */

export type AmlSettings = { cashThreshold: number; windowDays: number; manyLearners: number };
export const DEFAULT_AML: AmlSettings = { cashThreshold: 20_000_000, windowDays: 7, manyLearners: 5 };

export function amlSettings(v: Partial<AmlSettings> | null | undefined): AmlSettings {
  const n = (x: unknown, d: number, lo: number, hi: number) => { const k = Number(x); return Number.isFinite(k) ? Math.min(hi, Math.max(lo, Math.round(k))) : d; };
  return {
    cashThreshold: n(v?.cashThreshold, DEFAULT_AML.cashThreshold, 100_000, 10_000_000_000),
    windowDays: n(v?.windowDays, DEFAULT_AML.windowDays, 1, 90),
    manyLearners: n(v?.manyLearners, DEFAULT_AML.manyLearners, 2, 100),
  };
}

export type MoneyIn = { id: string; kind: "fee" | "wallet"; schoolId: string; studentId: string | null; amount: number; method: string; phone: string | null; at: Date };
export type Overpaid = { refundId: string; schoolId: string; paymentId: string; invoiceDue: number; paidTotal: number; refundAmount: number };
export type AmlRule = "large_cash" | "structuring" | "many_learners" | "overpay_refund";
export type Alert = { key: string; rule: AmlRule; schoolId: string | null; phone: string | null; amount: number; subjects: string[]; details: string };

export const RULE_LABEL: Record<AmlRule, string> = {
  large_cash: "Large cash payment",
  structuring: "Several smaller payments adding up past the cash limit",
  many_learners: "One phone paying for many learners in several schools",
  overpay_refund: "Overpaid, then a refund asked for",
};

const DAY = 86_400_000;
const fmt = (n: number) => `UGX ${n.toLocaleString("en-GB")}`;
/** "+256772123456", "0772 123456" and "256772123456" are one phone. */
export const samePhone = (p: string | null) => (p ? p.replace(/\D/g, "").replace(/^0/, "256").replace(/^(?!256)/, "256") : null);

export function largeCash(rows: MoneyIn[], st: AmlSettings): Alert[] {
  return rows.filter((r) => r.method === "cash" && r.amount >= st.cashThreshold).map((r) => ({
    key: `large_cash:${r.id}`, rule: "large_cash", schoolId: r.schoolId, phone: samePhone(r.phone), amount: r.amount, subjects: [r.id],
    details: `One cash payment of ${fmt(r.amount)}, at or over ${fmt(st.cashThreshold)}.`,
  }));
}

/** Three or more payments from one phone within the window, each under the limit, together at or over it. */
export function structuring(rows: MoneyIn[], st: AmlSettings): Alert[] {
  const byPhone = new Map<string, MoneyIn[]>();
  for (const r of rows) {
    const p = samePhone(r.phone);
    if (!p || r.amount >= st.cashThreshold) continue;
    byPhone.set(p, [...(byPhone.get(p) ?? []), r]);
  }
  const out: Alert[] = [];
  for (const [phone, list] of byPhone) {
    list.sort((a, b) => a.at.getTime() - b.at.getTime());
    let start = 0, sum = 0;
    for (let end = 0; end < list.length; end++) {
      sum += list[end].amount;
      while (list[end].at.getTime() - list[start].at.getTime() > st.windowDays * DAY) sum -= list[start++].amount;
      if (end - start + 1 >= 3 && sum >= st.cashThreshold) {
        const win = list.slice(start, end + 1);
        out.push({ key: `structuring:${phone}:${win[0].id}`, rule: "structuring", schoolId: new Set(win.map((w) => w.schoolId)).size === 1 ? win[0].schoolId : null, phone, amount: sum,
          subjects: win.map((w) => w.id), details: `${win.length} payments from one phone within ${st.windowDays} days, each under ${fmt(st.cashThreshold)}, ${fmt(sum)} in all.` });
        start = end + 1; sum = 0; // the next alert starts after this group
      }
    }
  }
  return out;
}

/** One phone paying fees for many different learners, in more than one school, within 30 days. */
export function manyLearners(rows: MoneyIn[], st: AmlSettings, now: Date): Alert[] {
  const since = now.getTime() - 30 * DAY;
  const byPhone = new Map<string, MoneyIn[]>();
  for (const r of rows) {
    const p = samePhone(r.phone);
    if (!p || r.kind !== "fee" || !r.studentId || r.at.getTime() < since) continue;
    byPhone.set(p, [...(byPhone.get(p) ?? []), r]);
  }
  const out: Alert[] = [];
  for (const [phone, list] of byPhone) {
    const learners = new Set(list.map((r) => r.studentId)), schools = new Set(list.map((r) => r.schoolId));
    if (learners.size >= st.manyLearners && schools.size >= 2) {
      const month = now.toISOString().slice(0, 7);
      out.push({ key: `many_learners:${phone}:${month}`, rule: "many_learners", schoolId: null, phone, amount: list.reduce((a, r) => a + r.amount, 0), subjects: list.map((r) => r.id),
        details: `One phone paid for ${learners.size} learners in ${schools.size} schools in the last 30 days.` });
    }
  }
  return out;
}

/** A refund asked for on an invoice that had been paid more than it was due: money in, then out again. */
export function overpayRefund(rows: Overpaid[]): Alert[] {
  return rows.filter((r) => r.paidTotal > r.invoiceDue).map((r) => ({
    key: `overpay_refund:${r.refundId}`, rule: "overpay_refund", schoolId: r.schoolId, phone: null, amount: r.refundAmount, subjects: [r.paymentId, r.refundId],
    details: `The invoice was paid ${fmt(r.paidTotal)} against ${fmt(r.invoiceDue)} due, and a refund of ${fmt(r.refundAmount)} was asked for.`,
  }));
}

export function allAlerts(rows: MoneyIn[], overpaid: Overpaid[], st: AmlSettings, now: Date): Alert[] {
  return [...largeCash(rows, st), ...structuring(rows, st), ...manyLearners(rows, st, now), ...overpayRefund(overpaid)];
}
