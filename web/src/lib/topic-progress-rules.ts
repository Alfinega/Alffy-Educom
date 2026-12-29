/* Topic progress (C-EDU-117). Pure rules, shared by the server, the pages and the tests; no database here. */

export type TopicStateName = "not_started" | "started" | "covered";
export const STATE_LABEL: Record<TopicStateName, string> = { not_started: "Not started", started: "Started", covered: "Covered" };
export const MAX_NOTE = 500;

/** A topic is covered once any of its lessons says it finished the topic, whichever order they were recorded in. */
export const topicState = (lessons: { finished: boolean }[]): TopicStateName => (lessons.some((l) => l.finished) ? "covered" : lessons.length ? "started" : "not_started");

/** Topics covered and begun, with whole per cent. 100 only when every topic is covered. */
export function summarise(states: TopicStateName[]) {
  const topics = states.length, covered = states.filter((x) => x === "covered").length, started = states.filter((x) => x === "started").length;
  return { topics, covered, started, percent: !topics ? 0 : covered === topics ? 100 : Math.min(99, Math.floor((covered / topics) * 100)) };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Is this a real calendar day? 2027-02-30 is not. */
export const isDay = (v: string) => DAY.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

/** Why a lesson can't be recorded, or null. Days are compared as text, which works for YYYY-MM-DD. */
export function lessonRefusal(v: { taughtOn: string; note: string }, year: { startsOn: string; endsOn: string }, today: string): string | null {
  if (!isDay(v.taughtOn)) return "Choose the day of the lesson.";
  if (v.taughtOn > today) return "That day hasn't come yet. Record a lesson after it is taught.";
  if (v.taughtOn < year.startsOn || v.taughtOn > year.endsOn) return "That day isn't in this school year.";
  if (v.note.length > MAX_NOTE) return "Keep the note to 500 characters.";
  return null;
}
