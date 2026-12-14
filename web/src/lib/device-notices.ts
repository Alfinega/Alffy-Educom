/**
 * Notices that happen on this device only (back online, changes synced, a new version is ready). They join the
 * bell's list under "On this device" and, when the person allowed it, show as a system notification.
 * Browser-only: import from client components.
 */
export type DeviceNotice = { id: string; title: string; body?: string; tone?: "ok" | "warn"; at: string; action?: "reload" };

const KEY = "educom.device-notices";
export const NOTICE_EVENT = "educom:device-notice";

export function readDeviceNotices(): DeviceNotice[] {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "[]") as DeviceNotice[]; } catch { return []; }
}

export function clearDeviceNotices() {
  localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(NOTICE_EVENT));
}

/** Shows a system notification (phone or computer) if the person turned them on for this site. */
export async function systemNotify(title: string, opts: { body?: string; tag?: string; url?: string; sticky?: boolean } = {}) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const o: NotificationOptions & { requireInteraction?: boolean } = { body: opts.body, tag: opts.tag, icon: "/brand/png/icon-192.png", badge: "/brand/png/icon-192.png", data: { url: opts.url ?? "/" }, requireInteraction: opts.sticky };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) { await reg.showNotification(title, o); return; }
    new Notification(title, o);
  } catch { /* some browsers only allow it from the worker */ }
}

export function deviceNotice(n: Omit<DeviceNotice, "id" | "at">, opts: { system?: boolean } = { system: true }) {
  const prev = readDeviceNotices();
  // The same notice again within a minute (e.g. after the page reloads) isn't news.
  if (prev.some((x) => x.title === n.title && Date.now() - new Date(x.at).getTime() < 60_000)) return;
  const item: DeviceNotice = { ...n, id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: new Date().toISOString() };
  const list = [item, ...prev.filter((x) => x.title !== n.title)].slice(0, 20);
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* full */ }
  window.dispatchEvent(new Event(NOTICE_EVENT));
  if (opts.system) systemNotify(n.title, { body: n.body, tag: n.title });
}
