import type { Role } from "./rbac";

export type PollLike = { opensAt: Date; closesAt: Date; cancelledAt: Date | null; showResults: string; audience: string };
export type PollState = "scheduled" | "open" | "closed" | "cancelled";

export const AUDIENCE_LABEL: Record<string, string> = { everyone: "Everyone", staff: "Staff", students: "Students", parents: "Parents" };
export const STATE_LABEL: Record<PollState, string> = { scheduled: "Opens soon", open: "Open", closed: "Closed", cancelled: "Cancelled" };

export function pollState(p: PollLike, now = new Date()): PollState {
  if (p.cancelledAt) return "cancelled";
  if (now < p.opensAt) return "scheduled";
  if (now >= p.closesAt) return "closed";
  return "open";
}

const STAFF: Role[] = ["institution_admin", "hod", "staff"];

/** Can someone with these roles in the school vote in a poll for this audience? */
export function eligible(audience: string, roles: Iterable<Role>): boolean {
  const r = [...roles];
  switch (audience) {
    case "everyone": return r.length > 0;
    case "staff": return r.some((x) => STAFF.includes(x));
    case "students": return r.includes("student");
    case "parents": return r.includes("parent");
    default: return false;
  }
}

/** Totals are shown live only when the poll says so; otherwise not until it closes, even to the people running it. */
export function resultsVisible(p: PollLike, now = new Date()): boolean {
  const st = pollState(p, now);
  if (st === "closed") return true;
  return st === "open" && p.showResults === "live";
}

export type Tally = { id: string; label: string; votes: number; pct: number; winner: boolean };

/** Count ballots per option, highest first. Every option tied on the top count (above 0) is a winner. */
export function tally(options: { id: string; label: string }[], votes: { optionId: string }[]): { rows: Tally[]; total: number } {
  const n = new Map<string, number>();
  for (const v of votes) n.set(v.optionId, (n.get(v.optionId) ?? 0) + 1);
  const total = votes.length;
  const top = Math.max(0, ...options.map((o) => n.get(o.id) ?? 0));
  const rows = options.map((o) => {
    const c = n.get(o.id) ?? 0;
    return { id: o.id, label: o.label, votes: c, pct: total ? Math.round((c / total) * 1000) / 10 : 0, winner: top > 0 && c === top };
  });
  return { rows: rows.sort((a, b) => b.votes - a.votes), total };
}

/** Options typed one per line: "Label" or "Label | short statement". Blank lines and repeats are dropped. */
export function parseOptions(text: string): { label: string; detail: string }[] {
  const seen = new Set<string>();
  const out: { label: string; detail: string }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const [label, ...rest] = line.split("|");
    const l = label.trim().slice(0, 120);
    if (!l || seen.has(l.toLowerCase())) continue;
    seen.add(l.toLowerCase());
    out.push({ label: l, detail: rest.join("|").trim().slice(0, 500) });
  }
  return out;
}
