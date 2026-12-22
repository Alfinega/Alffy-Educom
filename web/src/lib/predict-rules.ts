/* Predicted scores (C-EDU-069), pure so they can be tested. A learner's next term in a subject is estimated from their
   published totals in the terms before, oldest first, using the straight line that fits them best. */

export type Prediction = { predicted: number; trend: "up" | "down" | "steady"; basis: number; confidence: "low" | "medium" | "high" };
const round1 = (n: number) => Math.round(n * 10) / 10;
const clamp = (n: number) => Math.max(0, Math.min(100, n));

/** Uses at most the last four terms, so an old result doesn't outweigh recent ones. null when there is nothing to go on. */
export function predictNext(totals: number[]): Prediction | null {
  const ys = totals.filter((t) => Number.isFinite(t)).slice(-4);
  const n = ys.length;
  if (!n) return null;
  if (n === 1) return { predicted: round1(clamp(ys[0])), trend: "steady", basis: 1, confidence: "low" };
  const xs = ys.map((_, i) => i);
  const mx = (n - 1) / 2, my = ys.reduce((a, b) => a + b, 0) / n;
  const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  const slope = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / sxx;
  // Halfway between the latest result and where the line points next: learners rarely keep climbing or falling at the full rate.
  const line = my + slope * (n - mx);
  const predicted = round1(clamp(ys[n - 1] + (line - ys[n - 1]) / 2));
  const trend = slope > 2 ? "up" : slope < -2 ? "down" : "steady";
  return { predicted, trend, basis: n, confidence: n >= 3 ? "high" : "medium" };
}

export type Risk = "at_risk" | "borderline" | "ok";
/** Below the pass mark is at risk; within 5 marks above it is borderline. */
export const riskOf = (predicted: number, passMark: number): Risk => (predicted < passMark ? "at_risk" : predicted < passMark + 5 ? "borderline" : "ok");

/** Share as a whole percentage, or null with nothing to divide by. */
export const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null);

/** Change between two averages, to one decimal; null if either is missing. */
export const change = (now: number | null, before: number | null) => (now == null || before == null ? null : round1(now - before));
