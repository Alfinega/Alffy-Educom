/* Questions and feedback (C-EDU-115). Pure rules, shared by the server, the forms and the tests; no database here. */

export const HELP_KINDS = ["question", "session", "feedback"] as const;
export type HelpKind = (typeof HELP_KINDS)[number];
export const KIND_LABEL: Record<HelpKind, string> = { question: "Question", session: "Session", feedback: "Feedback" };
export type HelpStatus = "open" | "answered" | "closed";
export const STATUS_LABEL: Record<HelpStatus, string> = { open: "Waiting for an answer", answered: "Answered", closed: "Closed" };
export const MAX_BODY = 4000;
export const MAX_OPEN = 10;
export const MAX_AN_HOUR = 30;

/** The person who asked, the one asked (or any admin, for feedback), someone who watches over the school, or nobody. */
export type Seat = "asker" | "answerer" | "overseer" | null;
export function seatOf(r: { kind: string; userId: string; toUserId: string | null }, me: { id: string; admin: boolean; safeguarding: boolean }): Seat {
  if (r.userId === me.id) return "asker";
  if (r.kind === "feedback") return me.admin ? "answerer" : null;
  if (r.toUserId === me.id) return "answerer";
  return me.admin || me.safeguarding ? "overseer" : null;
}

export function askRefusal(v: { kind: string; title: string; body: string }): string | null {
  if (!(HELP_KINDS as readonly string[]).includes(v.kind)) return "Choose a question, a session or feedback.";
  if (v.title.trim().length < 3 || v.title.trim().length > 120) return "Write a short title of 3 to 120 characters.";
  return bodyRefusal(v.body);
}
export function bodyRefusal(body: string): string | null {
  if (body.trim().length < 2) return "Write your message first.";
  if (body.length > MAX_BODY) return "Keep your message under 4,000 characters.";
  return null;
}

/** A session is set for a time to come, not further than 60 days away. */
export function sessionRefusal(at: Date, now: Date): string | null {
  if (Number.isNaN(at.getTime())) return "Choose a day and a time.";
  if (at <= now) return "Choose a time that is still to come.";
  if (at.getTime() - now.getTime() > 60 * 86_400_000) return "Choose a time in the next 60 days.";
  return null;
}

/** Who the request waits for after someone writes. */
export const statusAfter = (seat: "asker" | "answerer"): HelpStatus => (seat === "asker" ? "open" : "answered");
