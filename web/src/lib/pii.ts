import "server-only";
import { sealFor, unsealFor } from "./totp";

/* Sensitive identity numbers (national ID / NIN) are stored encrypted with AES-256-GCM (spec 5.3), under a key derived
   from MFA_ENCRYPTION_KEY for this purpose only. Rows saved before this change hold plain text until the daily job seals them. */

const PURPOSE = "national_id";
export const isSealed = (v: string) => v.startsWith("k1.");

export function sealId(v: string | null | undefined): string | null {
  const t = v?.trim();
  if (!t) return null;
  return isSealed(t) ? t : sealFor(PURPOSE, t);
}

export function openId(v: string | null | undefined): string | null {
  if (!v) return null;
  if (!isSealed(v)) return v; // not sealed yet
  try { return unsealFor(PURPOSE, v); } catch { return "[can't be read]"; }
}

/* Medical records (C-EDU-034, spec 5.3): a student's health fields are stored as one sealed value, { _sealed: "k1..." },
   under their own purpose key. Records saved before this change stay plain until the daily job seals them. */
const HEALTH = "health";
export type HealthRecord = Record<string, string>;

export function sealHealth(h: HealthRecord | null | undefined): HealthRecord {
  if (!h) return {};
  if (typeof h._sealed === "string" && isSealed(h._sealed)) return h;
  const fields = Object.fromEntries(Object.entries(h).filter(([, v]) => typeof v === "string" && v.trim()));
  return Object.keys(fields).length ? { _sealed: sealFor(HEALTH, JSON.stringify(fields)) } : {};
}

export function openHealth(h: HealthRecord | null | undefined): HealthRecord {
  if (!h) return {};
  if (typeof h._sealed !== "string") return h;
  try { return JSON.parse(unsealFor(HEALTH, h._sealed)) as HealthRecord; } catch { return { note: "[can't be read]" }; }
}

export const healthIsSealed = (h: HealthRecord | null | undefined) => !h || !Object.keys(h).length || (typeof h._sealed === "string" && isSealed(h._sealed));

/* Private biodata (C-EDU-052): religion, home location, family details and the like, kept as one sealed value
   { _sealed: "k1..." } under its own purpose key, like the medical record. */
const BIO = "biodata";
export function sealBio(b: Record<string, string> | null | undefined): Record<string, string> {
  if (!b) return {};
  if (typeof b._sealed === "string" && isSealed(b._sealed)) return b;
  const fields = Object.fromEntries(Object.entries(b).filter(([, v]) => typeof v === "string" && v.trim()));
  return Object.keys(fields).length ? { _sealed: sealFor(BIO, JSON.stringify(fields)) } : {};
}
export function openBio(b: Record<string, string> | null | undefined): Record<string, string> {
  if (!b) return {};
  if (typeof b._sealed !== "string") return b;
  try { return JSON.parse(unsealFor(BIO, b._sealed)) as Record<string, string>; } catch { return {}; }
}

/* A student's starting password (C-EDU-052), sealed so the school can print it until the student sets their own. */
const STARTING = "starting_password";
export const sealStarting = (pw: string) => sealFor(STARTING, pw);
export function openStarting(v: string | null | undefined): string | null {
  if (!v) return null;
  try { return unsealFor(STARTING, v); } catch { return null; }
}
