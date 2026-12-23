import "server-only";
import { and, desc, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { queuePush } from "./push";
import { tNotice } from "./i18n-dict";

/**
 * In-app notifications: the bell on the website and the Notifications screen in the apps.
 * Security notices (new sign-ins, sign-in prompts, two-step changes) land here; other modules can call notify().
 */

export type NotificationKind = "sign_in_prompt" | "new_sign_in" | "security" | "approval" | "school" | "system";

export type NotificationItem = {
  id: string; kind: NotificationKind; title: string; body: string; href: string | null; read: boolean; createdAt: string;
};

/** A sign-in waiting for this person's answer on a device where they're already signed in. */
export type PendingPrompt = { id: string; choices: number[]; device: string; ip: string | null; createdAt: string; expiresAt: string };

export type NotificationFeed = { items: NotificationItem[]; unread: number; prompt: PendingPrompt | null };

const KEEP_DAYS = 90;

export async function notify(userId: string, n: { kind: NotificationKind; title: string; body?: string; href?: string | null; promptId?: string | null }) {
  await db.insert(s.notifications).values({ userId, kind: n.kind, title: n.title, body: n.body ?? "", href: n.href ?? null, promptId: n.promptId ?? null });
  queuePush([userId], n);
}

/** "Phone (Android)", "Windows computer", "EDUCOM app" … from a user agent, for people to recognise their devices. */
export function deviceName(ua: string | null | undefined) {
  if (!ua) return "Unknown device";
  if (/okhttp|Expo|EDUCOM/i.test(ua)) return "EDUCOM app on Android";
  if (/Tauri/i.test(ua)) return "EDUCOM desktop app";
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : null;
  const os = /Android/.test(ua) ? "Android phone" : /iPhone|iPad/.test(ua) ? "iPhone" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : null;
  return browser && os ? `${browser} on ${os}` : browser ?? os ?? "Unknown device";
}

/** The person's notifications; with t, titles and texts are shown in their language (C-EDU-105). */
export async function feed(userId: string, limit = 30, t?: (en: string) => string): Promise<NotificationFeed> {
  const [rows, [{ unread }], prompt] = await Promise.all([
    db.select().from(s.notifications).where(eq(s.notifications.userId, userId)).orderBy(desc(s.notifications.createdAt)).limit(limit),
    db.select({ unread: sql<number>`count(*)::int` }).from(s.notifications).where(and(eq(s.notifications.userId, userId), isNull(s.notifications.readAt))),
    db.query.signInPrompts.findFirst({
      where: and(eq(s.signInPrompts.userId, userId), eq(s.signInPrompts.status, "pending"), gt(s.signInPrompts.expiresAt, new Date())),
      orderBy: desc(s.signInPrompts.createdAt),
    }),
  ]);
  // Old ones are cleared now and then, on the way past.
  if (Math.random() < 0.02) await db.delete(s.notifications).where(lt(s.notifications.createdAt, new Date(Date.now() - KEEP_DAYS * 86_400_000)));
  return {
    items: rows.map((r) => ({ id: r.id, kind: r.kind as NotificationKind, title: t ? tNotice(t, r.title) : r.title, body: t ? tNotice(t, r.body) : r.body, href: r.href, read: !!r.readAt, createdAt: r.createdAt.toISOString() })),
    unread,
    prompt: prompt ? { id: prompt.id, choices: prompt.choices, device: prompt.device ?? "Unknown device", ip: prompt.ip, createdAt: prompt.createdAt.toISOString(), expiresAt: prompt.expiresAt.toISOString() } : null,
  };
}

export async function markRead(userId: string, ids: string[] | "all") {
  await db.update(s.notifications).set({ readAt: new Date() })
    .where(and(eq(s.notifications.userId, userId), isNull(s.notifications.readAt), ids === "all" ? undefined : inArray(s.notifications.id, ids.length ? ids : ["00000000-0000-0000-0000-000000000000"])));
}
