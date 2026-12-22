/** Rules for the staff professional network (C-EDU-072). Pure, so they can be tested. */

export const MAX_SKILLS = 15;
export const STAFF_ROLES = ["institution_admin", "hod", "staff"] as const;

/** Skills typed as a comma-separated list: trimmed, spaces squeezed, duplicates (any case) dropped, 2 to 40 characters each, at most 15. */
export function normaliseSkills(raw: string | string[]): string[] {
  const parts = (Array.isArray(raw) ? raw : raw.split(",")).map((x) => x.trim().replace(/\s+/g, " ")).filter((x) => x.length >= 2 && x.length <= 40);
  const out: string[] = [];
  for (const p of parts) if (!out.some((o) => o.toLowerCase() === p.toLowerCase())) out.push(p);
  return out.slice(0, MAX_SKILLS);
}

export type Pair = { requesterId: string; addresseeId: string; status: string };
export type Link = "none" | "sent" | "received" | "connected" | "declined_by_them" | "declined_by_me";

/** Where two people stand, seen from `me`. */
export function linkState(pair: Pair | undefined, me: string): Link {
  if (!pair) return "none";
  if (pair.status === "accepted") return "connected";
  const mine = pair.requesterId === me;
  if (pair.status === "pending") return mine ? "sent" : "received";
  return mine ? "declined_by_them" : "declined_by_me";
}

/** What `me` may do next with this pair. A declined request can't be sent again by the same person; the other person may still ask. */
export function mayRequest(pair: Pair | undefined, me: string): { ok: true } | { ok: false; why: string } {
  const s = linkState(pair, me);
  if (s === "none" || s === "declined_by_me") return { ok: true };
  if (s === "connected") return { ok: false, why: "You're already connected." };
  if (s === "sent") return { ok: false, why: "You've already asked. They haven't answered yet." };
  if (s === "received") return { ok: false, why: "They've already asked you. Accept their request instead." };
  return { ok: false, why: "They declined your last request." };
}

/** Text for a search: every word must appear in the name, headline or a skill, any case. */
export function matchesProfile(p: { name: string; headline: string; skills: string[] }, query: string): boolean {
  const hay = [p.name, p.headline, ...p.skills].join(" ").toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}
