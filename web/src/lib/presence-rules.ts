/* Online status, typing and read receipts in chat, and which push services EDUCOM sends to (C-EDU-058). Pure rules, tested in tests/presence-rules.test.ts. */

/** Seen in the last two minutes counts as online. */
export const ONLINE_MS = 2 * 60_000;
/** Typing shows for six seconds after the last key press reaches the server. */
export const TYPING_MS = 6_000;
/** Presence is written at most once a minute per person. */
export const TOUCH_MS = 60_000;

type Pres = { lastSeenAt: Date | null; showOnline: boolean; readReceipts: boolean } | null | undefined;
const on = (p: Pres) => ({ show: p?.showOnline ?? true, receipts: p?.readReceipts ?? true });

/** Like the big messaging apps: you see others' online status and read receipts only while you share your own. */
export function visibleOnline(viewer: Pres, other: Pres, now: Date) {
  if (!on(viewer).show || !on(other).show || !other?.lastSeenAt) return false;
  return now.getTime() - other.lastSeenAt.getTime() < ONLINE_MS;
}
export const receiptsShared = (viewer: Pres, other: Pres) => on(viewer).receipts && on(other).receipts;

export const isTyping = (until: Date | null | undefined, now: Date) => !!until && until.getTime() > now.getTime();

/** Who has read up to my latest message, among the members whose receipts I may see. */
export function seenBy(lastMineAt: Date | null, others: { userId: string; lastReadAt: Date | null; shared: boolean }[]) {
  if (!lastMineAt) return [];
  return others.filter((o) => o.shared && o.lastReadAt && o.lastReadAt.getTime() >= lastMineAt.getTime()).map((o) => o.userId);
}

/** Push services of the major browsers. Subscriptions to any other address are refused, so EDUCOM can't be used to call arbitrary servers. */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /^[a-z0-9-]+\.push\.apple\.com$/, /^[a-z0-9-]+\.notify\.windows\.com$/];
export function pushEndpointOk(raw: string) {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && !u.username && !u.port && PUSH_HOSTS.some((r) => r.test(u.hostname)) && raw.length < 1000;
  } catch { return false; }
}
