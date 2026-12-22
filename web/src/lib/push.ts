import "server-only";
/* Web push notifications (C-EDU-058): the bell's notices also reach the person's phone or computer when EDUCOM isn't open.
   Off until VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are set. Only the title, a short body and the page go to the push service. */
import { after } from "next/server";
import { eq, inArray } from "drizzle-orm";
import * as webpush from "web-push";
import { db, schema as s } from "@/db";
import { pushEndpointOk } from "@/lib/presence-rules";

export const pushReady = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
export const vapidPublicKey = () => process.env.VAPID_PUBLIC_KEY ?? null;
let configured = false;
function setup() {
  if (configured || !pushReady()) return pushReady();
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:security@alfinega.com", process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  configured = true;
  return true;
}

export type PushNote = { title: string; body?: string | null; href?: string | null };

/** Sends after the response, so a slow push service never delays the page. Never throws. */
export function queuePush(userIds: string[], n: PushNote) {
  if (!userIds.length || !pushReady()) return;
  const run = () => sendPush(userIds, n).catch((e) => console.error("push failed", e));
  try { after(run); } catch { void run(); }
}

export async function sendPush(userIds: string[], n: PushNote) {
  if (!setup()) return { sent: 0, removed: 0 };
  const subs = await db.select().from(s.pushSubscriptions).where(inArray(s.pushSubscriptions.userId, [...new Set(userIds)]));
  const body = JSON.stringify({ title: n.title.slice(0, 120), body: (n.body ?? "").slice(0, 240), url: n.href && n.href.startsWith("/") ? n.href : "/notifications" });
  let sent = 0, removed = 0;
  for (const sub of subs) {
    if (!pushEndpointOk(sub.endpoint)) { await db.delete(s.pushSubscriptions).where(eq(s.pushSubscriptions.id, sub.id)); removed++; continue; }
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, body, { TTL: 24 * 3600, urgency: "normal", timeout: 8000 });
      await db.update(s.pushSubscriptions).set({ lastUsedAt: new Date() }).where(eq(s.pushSubscriptions.id, sub.id));
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      // Gone or not found: the browser unsubscribed or the person cleared the site's data.
      if (code === 404 || code === 410) { await db.delete(s.pushSubscriptions).where(eq(s.pushSubscriptions.id, sub.id)); removed++; }
      else console.error("push send", code ?? (e as Error).message);
    }
  }
  return { sent, removed };
}
