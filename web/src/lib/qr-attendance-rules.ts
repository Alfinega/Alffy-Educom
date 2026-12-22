/** Pure rules for QR registers and the location check (C-EDU-059). Shared by the server and the tests. */
import { createHmac, timingSafeEqual } from "node:crypto";

/** A code on the teacher's screen changes every WINDOW_S seconds; the one before it is still accepted. */
export const WINDOW_S = 20;
export const MINUTES = { min: 5, max: 120, default: 15 };
export const LATE_DEFAULT = 10;
export const RADIUS = { min: 30, max: 2000, default: 150 };
/** A phone that can't place itself closer than this is asked to try again outdoors or by a window. */
export const MAX_ACCURACY_M = 300;
/** The most of a phone's stated accuracy given as benefit of the doubt. */
const ACCURACY_ALLOWANCE_M = 100;

export const windowAt = (ms: number) => Math.floor(ms / 1000 / WINDOW_S);

function sig(secret: string, id: string, w: number) {
  return createHmac("sha256", secret).update(`${id}.${w}`).digest("base64url").slice(0, 16);
}

/** What the QR code holds after /attend/. */
export const codeFor = (id: string, secret: string, ms: number) => {
  const w = windowAt(ms);
  return `${id}.${w}.${sig(secret, id, w)}`;
};

export function parseCode(code: string): { id: string; w: number; sig: string } | null {
  const m = /^([0-9a-f-]{36})\.(\d{1,12})\.([A-Za-z0-9_-]{16})$/.exec(code);
  return m ? { id: m[1], w: Number(m[2]), sig: m[3] } : null;
}

/** True when the code is this window's or the last one's, and was signed with this register's secret. */
export function codeValid(secret: string, p: { id: string; w: number; sig: string }, nowMs: number) {
  const now = windowAt(nowMs);
  if (p.w !== now && p.w !== now - 1) return false;
  const want = Buffer.from(sig(secret, p.id, p.w));
  const got = Buffer.from(p.sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

/** Metres between two points on the earth (haversine). */
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export type Fix = { lat: number; lng: number; accuracy: number };
export type Verdict = { ok: true; distance: number | null } | { ok: false; reason: "missing" | "imprecise" | "outside"; distance: number | null };

const validFix = (f: Fix | null): f is Fix => !!f && Number.isFinite(f.lat) && Number.isFinite(f.lng) && Number.isFinite(f.accuracy)
  && Math.abs(f.lat) <= 90 && Math.abs(f.lng) <= 180 && f.accuracy >= 0;

/** Whether a scan is close enough to where the teacher stood. No centre means the check is off. */
export function locationVerdict(center: { lat: number; lng: number; radiusM: number } | null, fix: Fix | null): Verdict {
  if (!center) return { ok: true, distance: null };
  if (!validFix(fix)) return { ok: false, reason: "missing", distance: null };
  if (fix.accuracy > MAX_ACCURACY_M) return { ok: false, reason: "imprecise", distance: null };
  const d = Math.round(distanceM(center, fix));
  return d - Math.min(fix.accuracy, ACCURACY_ALLOWANCE_M) <= center.radiusM ? { ok: true, distance: d } : { ok: false, reason: "outside", distance: d };
}

export const checkinStatus = (atMs: number, lateAfterMs: number): "present" | "late" => (atMs > lateAfterMs ? "late" : "present");

/** Problems with the teacher's settings, or null. */
export function sessionProblem(v: { minutes: number; lateAfter: number; radiusM: number | null; lat: number | null; lng: number | null }): string | null {
  if (!Number.isInteger(v.minutes) || v.minutes < MINUTES.min || v.minutes > MINUTES.max) return `Keep the register open for ${MINUTES.min} to ${MINUTES.max} minutes.`;
  if (!Number.isInteger(v.lateAfter) || v.lateAfter < 0 || v.lateAfter > v.minutes) return "Late after must be between 0 minutes and the time the register is open.";
  if (v.radiusM !== null) {
    if (!Number.isInteger(v.radiusM) || v.radiusM < RADIUS.min || v.radiusM > RADIUS.max) return `The distance must be ${RADIUS.min} to ${RADIUS.max} metres.`;
    if (v.lat === null || v.lng === null || !validFix({ lat: v.lat, lng: v.lng, accuracy: 0 })) return "Your device didn't give its location. Allow location for EDUCOM, or turn the location check off.";
  }
  return null;
}

export const REFUSAL: Record<"missing" | "imprecise" | "outside", string> = {
  missing: "This register checks where you are. Allow location for EDUCOM in your browser, then scan again.",
  imprecise: "Your phone can't tell where you are precisely enough. Move near a window or outside, then scan again.",
  outside: "You seem to be too far from your class to check in. Ask your teacher if this is wrong.",
};

/** Problems with a to-do, or null. */
export function todoProblem(v: { title: string; notes: string; dueOn: string | null }): string | null {
  const t = v.title.trim();
  if (!t) return "Give the to-do a title.";
  if (t.length > 200) return "Keep the title under 200 characters.";
  if (v.notes.length > 2000) return "Keep the notes under 2,000 characters.";
  if (v.dueOn !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(v.dueOn) || Number.isNaN(Date.parse(`${v.dueOn}T12:00:00Z`)))) return "That due date isn't a real date.";
  return null;
}
