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
