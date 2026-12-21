/* Notification settings (C-EDU-017): which kinds of school notice a person gets in the app. Pure, unit-tested. */

export const NOTICE_TOPICS = [
  { key: "announcements", label: "Announcements" },
  { key: "events", label: "Events and reminders" },
  { key: "results", label: "Results, report and exam marks" },
  { key: "attendance", label: "Attendance alerts" },
  { key: "fees", label: "Fees, invoices and payments" },
  { key: "learning", label: "Assignments, exams and online classes" },
  { key: "chat", label: "New chat messages" },
  { key: "hr", label: "Leave decisions" },
] as const;

export type NoticeTopic = (typeof NOTICE_TOPICS)[number]["key"];
const KEYS = new Set<string>(NOTICE_TOPICS.map((t) => t.key));

/**
 * Safety, security and approval notices have no topic and always arrive, so nobody can switch off a warning
 * about their own account. A person can switch off any topic; everything is on by default.
 */
export function wantsNotice(muted: readonly string[] | null | undefined, topic: NoticeTopic | undefined): boolean {
  if (!topic) return true;
  return !(muted ?? []).includes(topic);
}

/** The muted topics from a settings form: every known topic whose box was left unticked. */
export function mutedFromForm(fd: { has(name: string): boolean }): NoticeTopic[] {
  return NOTICE_TOPICS.filter((t) => !fd.has(`topic-${t.key}`)).map((t) => t.key);
}

/** Drops anything that isn't a known topic (for data read back from the database). */
export function cleanMuted(v: unknown): NoticeTopic[] {
  return Array.isArray(v) ? (v.filter((x) => typeof x === "string" && KEYS.has(x)) as NoticeTopic[]) : [];
}
