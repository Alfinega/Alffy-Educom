/* Audit log search filters (C-EDU-037): read from the page's query string, checked and bounded. Pure, so it can be tested. */

export const AUDIT_PAGE_SIZE = 100;

export type AuditFilter = {
  user?: string;        // a user id, or "system" for rows with no person
  action?: string;      // exact action, or a prefix ending in "." such as "fees."
  entity?: string;
  entityId?: string;
  q?: string;           // words to find in the details
  from?: Date;          // start of that day in Kampala
  to?: Date;            // end of that day in Kampala (exclusive)
  page: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const one = (v: unknown) => (Array.isArray(v) ? v[0] : v);
const text = (v: unknown, max: number) => {
  const t = typeof one(v) === "string" ? String(one(v)).trim() : "";
  return t ? t.slice(0, max) : undefined;
};

/** Midnight at the start of a Kampala calendar day (UTC+3, no daylight saving). */
export function kampalaDay(day: string): Date | undefined {
  if (!DAY.test(day)) return undefined;
  const d = new Date(`${day}T00:00:00+03:00`);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export function parseAuditFilter(sp: Record<string, unknown>): AuditFilter {
  const user = text(sp.user, 40);
  const action = text(sp.action, 60);
  const entity = text(sp.entity, 40);
  const fromDay = text(sp.from, 10);
  const toDay = text(sp.to, 10);
  const page = Math.min(Math.max(Number.parseInt(String(one(sp.page) ?? "1"), 10) || 1, 1), 1000);
  const to = toDay ? kampalaDay(toDay) : undefined;
  return {
    user: user && (user === "system" || UUID.test(user)) ? user : undefined,
    action: action && /^[a-z0-9_.-]+$/i.test(action) ? action : undefined,
    entity: entity && /^[a-z0-9_.-]+$/i.test(entity) ? entity : undefined,
    entityId: text(sp.entityId, 80),
    q: text(sp.q, 80),
    from: fromDay ? kampalaDay(fromDay) : undefined,
    to: to ? new Date(to.getTime() + 86_400_000) : undefined,
    page,
  };
}

/** Escapes % and _ so a search for them matches them literally in ILIKE. */
export const likeText = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** The query string for a filter, for links to other pages and the download. */
export function auditQuery(sp: Record<string, unknown>, extra: Record<string, string | number> = {}) {
  const keep = ["user", "action", "entity", "entityId", "q", "from", "to"];
  const p = new URLSearchParams();
  for (const k of keep) { const v = text(sp[k], 80); if (v) p.set(k, v); }
  for (const [k, v] of Object.entries(extra)) p.set(k, String(v));
  return p.toString();
}
