/** Courses (C-EDU-078). Pure rules; no database. */
export type Mode = "self_paced" | "drip" | "cohort";
export const MODE_LABEL: Record<Mode, string> = { self_paced: "Self-paced: every lesson open at once", drip: "Drip: one lesson opens every few days after joining", cohort: "Cohort: everyone follows the same timetable from a start date" };
export const COURSE_MAX_PRICE = 500_000;
export const LESSON_MAX = 20_000;
export const MAX_LESSONS = 100;

/** When lesson number `position` (0 first) opens for someone who joined at `enrolledAt`. */
export function opensAt(c: { mode: string; dripDays: number; cohortStart: Date | null }, position: number, enrolledAt: Date): Date {
  if (c.mode === "drip") return new Date(enrolledAt.getTime() + position * c.dripDays * 86400_000);
  if (c.mode === "cohort" && c.cohortStart) return new Date(c.cohortStart.getTime() + position * c.dripDays * 86400_000);
  return enrolledAt;
}

export function courseRefusal(o: { price: number; mode: string; dripDays: number; cohortStart: Date | null; now?: Date }): string | null {
  if (!Number.isInteger(o.price) || o.price < 0 || o.price > COURSE_MAX_PRICE) return `Set a price of 0 (free) to ${COURSE_MAX_PRICE.toLocaleString("en-GB")}.`;
  if (o.price > 0 && o.price < 500) return "A paid course costs at least 500.";
  if (!["self_paced", "drip", "cohort"].includes(o.mode)) return "Choose self-paced, drip or cohort.";
  if (o.mode !== "self_paced" && (!Number.isInteger(o.dripDays) || o.dripDays < 1 || o.dripDays > 30)) return "Lessons open every 1 to 30 days.";
  if (o.mode === "cohort" && !o.cohortStart) return "A cohort course needs a start date.";
  if (o.mode === "cohort" && o.cohortStart && o.cohortStart < (o.now ?? new Date())) return "The cohort start date has to be in the future.";
  return null;
}

/** Whether someone may join now. */
export function joinRefusal(c: { status: string; mode: string; cohortStart: Date | null; lessons: number }, already: boolean, now = new Date()): string | null {
  if (c.status !== "live") return "This course isn't open.";
  if (already) return "Already joined.";
  if (c.lessons === 0) return "This course has no lessons yet.";
  if (c.mode === "cohort" && c.cohortStart && now >= c.cohortStart) return "This cohort has already started.";
  return null;
}

/** How far a learner is, in whole per cent. 100 only when every lesson is done. */
export const percentDone = (done: number, lessons: number) => (lessons <= 0 ? 0 : done >= lessons ? 100 : Math.min(99, Math.floor((done / lessons) * 100)));

/** A certificate's number: easy to read out, no letters or digits that look alike. */
export function certificateNo(bytes: Uint8Array): string {
  const abc = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  const c = [...bytes.slice(0, 10)].map((b) => abc[b % abc.length]).join("");
  return `EC-${c.slice(0, 5)}-${c.slice(5)}`;
}
