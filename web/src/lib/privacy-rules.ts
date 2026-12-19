/* Data protection records (Uganda Data Protection and Privacy Act 2019). Pure helpers. The number of days a school gives
   itself to answer a request is its own setting (default 30), to be confirmed with its legal adviser. */

export const DEFAULT_REQUEST_DAYS = 30;

export function dueOn(receivedOn: string, days = DEFAULT_REQUEST_DAYS): string {
  return new Date(Date.parse(receivedOn) + days * 86_400_000).toISOString().slice(0, 10);
}

export type RequestState = "open" | "in_progress" | "completed" | "refused";
export const isOverdue = (r: { status: RequestState; dueOn: string }, today: string) => (r.status === "open" || r.status === "in_progress") && today > r.dueOn;

/** Hours since a breach was found, for the "report without delay" reminder. */
export const hoursSince = (at: Date, now = new Date()) => Math.floor((now.getTime() - at.getTime()) / 3_600_000);

export const KIND_LABEL = { access: "See their data", correction: "Correct their data", deletion: "Delete their data", objection: "Stop a use of their data", other: "Other" } as const;
export const DATA_KINDS = ["Names and contacts", "Dates of birth", "ID numbers", "Health records", "Grades and reports", "Fees and payments", "Chats", "Photos"] as const;
