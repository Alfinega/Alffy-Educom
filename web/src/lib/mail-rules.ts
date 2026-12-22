/* School mail inside EDUCOM (C-EDU-089). Pure rules: limits, folders, subjects and who a message goes to. */

export const SUBJECT_MAX = 200, BODY_MAX = 20_000, RECIPIENTS_MAX = 200;
export const FOLDERS = ["inbox", "sent", "drafts", "archive", "trash"] as const;
export type Folder = (typeof FOLDERS)[number];
export const FOLDER_LABEL: Record<Folder, string> = { inbox: "Inbox", sent: "Sent", drafts: "Drafts", archive: "Archive", trash: "Bin" };
/** Where a received message can be moved; the sender's copy moves between sent and the bin. */
export const RECEIVED_FOLDERS = ["inbox", "archive", "trash"] as const;

export function subjectRefusal(s: string) {
  const t = s.trim();
  if (!t) return "Give the message a subject.";
  if (t.length > SUBJECT_MAX) return `Keep the subject under ${SUBJECT_MAX} characters.`;
  return null;
}
export function bodyRefusal(b: string) {
  if (!b.trim()) return "Write a message.";
  if (b.length > BODY_MAX) return `Messages can be up to ${BODY_MAX.toLocaleString("en-GB")} characters.`;
  return null;
}

/** "Re: Fees" stays "Re: Fees" when replied to again; "Fwd:" likewise. */
export function replySubject(s: string, kind: "re" | "fwd") {
  const base = s.replace(/^\s*((re|fwd?|aw|tr)\s*:\s*)+/i, "").trim();
  return `${kind === "re" ? "Re" : "Fwd"}: ${base}`.slice(0, SUBJECT_MAX);
}

/** The earlier message under a reply or forward, as plain quoted text. */
export function quoted(from: string, when: string, body: string) {
  return `\n\nOn ${when}, ${from} wrote:\n${body.split("\n").map((l) => `> ${l}`).join("\n")}`;
}

/** Who a message goes to: unique, not the sender, To wins over Cc, and every one must be allowed. */
export function planRecipients(v: { sender: string; to: string[]; cc: string[]; allowed: (id: string) => boolean }): { ok: true; to: string[]; cc: string[] } | { ok: false; error: string } {
  const to = [...new Set(v.to)].filter((x) => x !== v.sender);
  const cc = [...new Set(v.cc)].filter((x) => x !== v.sender && !to.includes(x));
  if (!to.length) return { ok: false, error: "Add at least one person to send to." };
  if (to.length + cc.length > RECIPIENTS_MAX) return { ok: false, error: `A message can go to up to ${RECIPIENTS_MAX} people. For a whole school, use Announcements.` };
  const bad = [...to, ...cc].filter((x) => !v.allowed(x));
  if (bad.length) return { ok: false, error: bad.length === 1 ? "You can't send mail to one of the people you picked." : `You can't send mail to ${bad.length} of the people you picked.` };
  return { ok: true, to, cc };
}

/** A short line of the body for lists. */
export const snippet = (body: string, n = 120) => { const t = body.replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
