import type { GradeBand, PromotionResult, SchoolSettings } from "@/db/schema";

export const round1 = (n: number) => Math.round(n * 10) / 10;

/** Weighted total out of 100 from coursework and exam scores (each out of 100). */
export function weightedTotal(coursework: number | null, exam: number | null, courseworkWeight: number): number | null {
  if (coursework == null && exam == null) return null;
  const cw = coursework ?? 0;
  const ex = exam ?? 0;
  return round1((cw * courseworkWeight + ex * (100 - courseworkWeight)) / 100);
}

export function gradeFor(total: number | null, scale: GradeBand[]): GradeBand | null {
  if (total == null) return null;
  const sorted = [...scale].sort((a, b) => b.min - a.min);
  return sorted.find((b) => total >= b.min) ?? sorted[sorted.length - 1] ?? null;
}

export type SubjectScore = { subjectName: string; category: "core" | "elective" | "extra"; weight: number; total: number | null };

/** Subject-weighted average, ignoring extra-curricular and missing scores. */
export function weightedAverage(scores: SubjectScore[]): number | null {
  const counted = scores.filter((s) => s.total != null && s.category !== "extra");
  const w = counted.reduce((a, s) => a + s.weight, 0);
  if (!w) return null;
  return round1(counted.reduce((a, s) => a + (s.total as number) * s.weight, 0) / w);
}

export function gpa(scores: SubjectScore[], scale: GradeBand[]): number | null {
  const counted = scores.filter((s) => s.total != null && s.category !== "extra");
  if (!counted.length) return null;
  const pts = counted.map((s) => (gradeFor(s.total, scale)?.points ?? 0) * s.weight);
  const w = counted.reduce((a, s) => a + s.weight, 0);
  return Math.round((pts.reduce((a, b) => a + b, 0) / w) * 100) / 100;
}

/** Competition ranking (1,2,2,4) by average, highest first. Missing averages are unranked. */
export function rank<T extends { average: number | null }>(rows: T[]): (T & { position: number | null })[] {
  const sorted = rows.filter((r) => r.average != null).sort((a, b) => (b.average as number) - (a.average as number));
  const pos = new Map<T, number>();
  sorted.forEach((r, i) => pos.set(r, i > 0 && sorted[i - 1].average === r.average ? pos.get(sorted[i - 1])! : i + 1));
  return rows.map((r) => ({ ...r, position: pos.get(r) ?? null }));
}

export function promotionDecision(
  student: { studentId: string; name: string },
  scores: SubjectScore[],
  settings: SchoolSettings,
  isFinalLevel: boolean,
): PromotionResult {
  const { promotion, grading } = settings;
  const average = weightedAverage(scores);
  const graded = scores.filter((s) => s.total != null && s.category !== "extra");
  const failedList = graded.filter((s) => (s.total as number) < grading.passMark);
  const failedCore = failedList.filter((s) => s.category === "core").map((s) => s.subjectName);
  if (average == null) {
    return { ...student, average, failed: 0, failedCore: [], decision: "no_results", distinction: false };
  }
  const coreOk = !promotion.coreMustPass || failedCore.length === 0;
  const passes = average >= promotion.minAverage && failedList.length <= promotion.maxFailedSubjects && coreOk;
  // Carry-over: not at the graduating level, average met, core rule met, and only a few failed subjects over the limit.
  const carry = promotion.carryOverMax ?? 0;
  const carries = !passes && !isFinalLevel && carry > 0 && average >= promotion.minAverage && coreOk
    && failedList.length <= promotion.maxFailedSubjects + carry;
  return {
    ...student,
    average,
    failed: failedList.length,
    failedCore,
    decision: passes ? (isFinalLevel ? "graduate" : "promote") : carries ? "promote" : "repeat",
    distinction: average >= promotion.distinctionAverage,
    ...(carries ? { carried: failedList.map((s) => s.subjectName) } : {}),
  };
}

/** Uganda-style default settings. Grade bands are a placeholder for the school to edit. */
export const defaultSettings: SchoolSettings = {
  grading: {
    courseworkWeight: 30,
    passMark: 50,
    publishing: "admin_approval",
    lockAfterSubmit: true,
    scale: [
      { grade: "A", min: 80, points: 5, remark: "Excellent" },
      { grade: "B", min: 70, points: 4, remark: "Very good" },
      { grade: "C", min: 60, points: 3, remark: "Good" },
      { grade: "D", min: 50, points: 2, remark: "Fair" },
      { grade: "E", min: 40, points: 1, remark: "Weak" },
      { grade: "F", min: 0, points: 0, remark: "Fail" },
    ],
  },
  promotion: { minAverage: 50, maxFailedSubjects: 2, distinctionAverage: 80, coreMustPass: true, mode: "manual" },
  houses: ["Nile", "Elgon", "Rwenzori", "Victoria"],
  receiptPrefix: "RCP",
  settlementDelayDays: 1,
};
