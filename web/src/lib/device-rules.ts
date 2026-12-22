/* Attendance from biometric devices (C-EDU-092). Pure rules. Fingerprints and faces stay on the device: EDUCOM receives only
   the person's code as set on the device (admission number, student number or staff number), the time and the direction. */

export const PUNCH_BATCH_MAX = 500, NAME_MAX = 80;
export const DEVICE_AUDIENCES = ["students", "staff", "both"] as const;
export type DeviceAudience = (typeof DEVICE_AUDIENCES)[number];
export const TOKEN_PREFIX = "edd_";
export type Direction = "in" | "out" | "unknown";
export type Outcome = "present" | "late" | "already_marked" | "duplicate" | "out_punch" | "unknown_person" | "not_enrolled" | "outside_year" | "not_school_day" | "too_old" | "in_future" | "wrong_audience";
export const OUTCOME_LABEL: Record<Outcome, string> = {
  present: "Marked present", late: "Marked late", already_marked: "Already marked that day", duplicate: "Sent before", out_punch: "Leaving (recorded only)",
  unknown_person: "No one with that code", not_enrolled: "Not in a class this year", outside_year: "Outside the school year", not_school_day: "Weekend", too_old: "Older than 7 days", in_future: "Time is in the future", wrong_audience: "Device isn't for this group",
};

/** Kampala date and time of an instant. Uganda has no daylight saving: UTC+3 all year. */
export function kampala(at: Date) {
  const k = new Date(at.getTime() + 3 * 3600_000).toISOString();
  return { date: k.slice(0, 10), time: k.slice(11, 16) };
}

export const isTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
/** First arrival of the day: on time up to and including the late time, late after it. */
export const arrivalStatus = (time: string, lateAfter: string): "present" | "late" => (time > lateAfter ? "late" : "present");

export const normCode = (c: string) => c.trim().toUpperCase().replace(/\s+/g, "");

export type RawPunch = { code?: unknown; at?: unknown; direction?: unknown };
/** Checks one punch from a device. Returns the cleaned punch or why it was refused before any lookup. */
export function readPunch(p: RawPunch, now: Date): { ok: true; code: string; at: Date; direction: Direction } | { ok: false; outcome: Outcome | "invalid"; error: string } {
  const code = typeof p.code === "string" || typeof p.code === "number" ? normCode(String(p.code)) : "";
  if (!code || code.length > 40) return { ok: false, outcome: "invalid", error: "code must be the person's number as set on the device" };
  const at = typeof p.at === "string" ? new Date(p.at) : typeof p.at === "number" ? new Date(p.at * 1000) : new Date(NaN);
  if (Number.isNaN(at.getTime()) || (typeof p.at === "string" && !/[zZ]|[+-]\d\d:?\d\d$/.test(p.at))) return { ok: false, outcome: "invalid", error: "at must be an ISO time with a zone (or Unix seconds)" };
  if (at.getTime() > now.getTime() + 5 * 60_000) return { ok: false, outcome: "in_future", error: "time is in the future; check the device clock" };
  if (at.getTime() < now.getTime() - 7 * 86_400_000) return { ok: false, outcome: "too_old", error: "older than 7 days" };
  const d = typeof p.direction === "string" ? p.direction.toLowerCase() : "";
  const direction: Direction = d === "in" || d === "0" || d === "checkin" ? "in" : d === "out" || d === "1" || d === "checkout" ? "out" : "unknown";
  return { ok: true, code, at, direction };
}

export function deviceRefusal(v: { name: string; lateAfter: string; audience: string }): string | null {
  if (!v.name.trim()) return "Give the device a name.";
  if (v.name.trim().length > NAME_MAX) return `Keep the name under ${NAME_MAX} characters.`;
  if (!isTime(v.lateAfter)) return "Give the late time as HH:MM, for example 08:00.";
  if (!(DEVICE_AUDIENCES as readonly string[]).includes(v.audience)) return "Choose students, staff or both.";
  return null;
}
