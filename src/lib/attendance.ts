/** Attendance maths. "Late" counts as attended; "excused" is left out of the denominator. */
export type Mark = "present" | "late" | "absent" | "excused";

export function attendancePct(marks: Mark[]): number | null {
  const counted = marks.filter((m) => m !== "excused");
  if (!counted.length) return null;
  return Math.round((counted.filter((m) => m !== "absent").length / counted.length) * 1000) / 10;
}

export function tally(marks: Mark[]) {
  const t = { present: 0, late: 0, absent: 0, excused: 0 };
  for (const m of marks) t[m]++;
  return t;
}
