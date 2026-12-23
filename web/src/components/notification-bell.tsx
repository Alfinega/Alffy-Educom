"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { NOTICE_EVENT, clearDeviceNotices, deviceNotice, readDeviceNotices, systemNotify, type DeviceNotice } from "@/lib/device-notices";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";

type Item = { id: string; kind: string; title: string; body: string; href: string | null; read: boolean; createdAt: string };
type Prompt = { id: string; choices: number[]; device: string; ip: string | null; createdAt: string; expiresAt: string };
type Feed = { items: Item[]; unread: number; prompt: Prompt | null };

const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

/** The bell in the top bar: notifications, and the "Is it you trying to sign in?" prompt when one is waiting. */
export function NotificationBell() {
  const t = useT();
  const [feed, setFeed] = useState<Feed | null>(null);
  const [open, setOpen] = useState(false);
  const [answer, setAnswer] = useState<{ ok: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [local, setLocal] = useState<DeviceNotice[]>([]);
  const [seenAt, setSeenAt] = useState(0);
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("unsupported");

  // Notices from this device (back online, synced, new version), kept in this browser.
  useEffect(() => {
    const sync = () => { setLocal(readDeviceNotices()); setSeenAt(Number(localStorage.getItem("educom.device-notices.seen")) || 0); };
    const first = setTimeout(() => { sync(); setPerm(typeof Notification === "undefined" ? "unsupported" : Notification.permission); }, 0);
    window.addEventListener(NOTICE_EVENT, sync);
    return () => { clearTimeout(first); window.removeEventListener(NOTICE_EVENT, sync); };
  }, []);

  // A new version of the website: tell the person once, with a reload button.
  useEffect(() => {
    let current: string | null = null, told = false;
    const check = async () => {
      try {
        const { version } = await (await fetch("/api/version", { cache: "no-store" })).json() as { version: string };
        if (current === null) current = version;
        else if (version !== current && !told) {
          told = true;
          deviceNotice({ title: "A new version of EDUCOM is ready", body: "Reload to use it. Your work is kept.", tone: "ok", action: "reload" });
        }
      } catch { /* offline */ }
    };
    check();
    const t = setInterval(check, 5 * 60_000);
    window.addEventListener("focus", check);
    return () => { clearInterval(t); window.removeEventListener("focus", check); };
  }, []);

  // System notifications for new items from the server (only ones this browser hasn't announced yet).
  useEffect(() => {
    if (!feed || perm !== "granted") return;
    let told: string[] = [];
    try { told = JSON.parse(localStorage.getItem("educom.notified") ?? "[]"); } catch { /* none */ }
    const fresh = feed.items.filter((i) => !i.read && !told.includes(i.id) && Date.now() - new Date(i.createdAt).getTime() < 15 * 60_000);
    if (feed.prompt && !told.includes(feed.prompt.id)) {
      systemNotify("Are you trying to sign in?", { body: `${feed.prompt.device}. Open EDUCOM to answer.`, tag: feed.prompt.id, sticky: true });
      told.push(feed.prompt.id);
    }
    for (const i of fresh.filter((x) => x.kind !== "sign_in_prompt").slice(0, 3)) systemNotify(i.title, { body: i.body, tag: i.id, url: i.href ?? "/notifications" });
    told.push(...fresh.map((i) => i.id));
    localStorage.setItem("educom.notified", JSON.stringify(told.slice(-200)));
  }, [feed, perm]);

  async function allowSystem() {
    if (typeof Notification === "undefined") return;
    const p = await Notification.requestPermission();
    setPerm(p);
    if (p === "granted") systemNotify("Notifications are on", { body: "EDUCOM will tell you about sign-ins, results, fees, messages and more on this device." });
  }

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/notifications", { cache: "no-store" });
      if (r.ok) setFeed(await r.json());
    } catch { /* offline: keep what we have */ }
  }, []);

  // Every 15 seconds, every 4 while a sign-in is waiting, and when the tab comes back.
  const waiting = !!feed?.prompt;
  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(load, waiting ? 4000 : 15_000);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => { clearTimeout(first); clearInterval(t); window.removeEventListener("focus", onFocus); };
  }, [load, waiting]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  async function post(body: unknown) {
    const r = await fetch("/api/notifications", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return (await r.json().catch(() => ({}))) as { ok?: boolean; message?: string; error?: string };
  }

  async function decide(a: number | "deny") {
    if (!feed?.prompt) return;
    setBusy(true);
    const r = await post({ prompt: feed.prompt.id, answer: a });
    setAnswer({ ok: !!r.ok, message: r.message ?? r.error ?? t("Done.") });
    setBusy(false);
    load();
  }

  async function openItem(i: Item) {
    if (!i.read) await post({ read: [i.id] });
    setOpen(false);
    load();
    if (i.href) router.push(i.href);
  }

  const upd = local.find((n) => n.action === "reload" && new Date(n.at).getTime() > seenAt);
  const reloadNow = () => {
    // The notice has done its job once the new version loads.
    localStorage.setItem("educom.device-notices", JSON.stringify(readDeviceNotices().filter((n) => n.action !== "reload")));
    location.reload();
  };
  const localNew = local.filter((n) => new Date(n.at).getTime() > seenAt).length;
  const unread = (feed?.unread ?? 0) + localNew;
  const prompt = feed?.prompt;
  return (
    <div className="relative" ref={box}>
      <button type="button" className="btn-secondary btn-sm relative" aria-label={unread ? fill(t("Notifications, %s unread"), unread) : t("Notifications")} aria-expanded={open} onClick={() => { setOpen(!open); if (!open) { load(); localStorage.setItem("educom.device-notices.seen", String(Date.now())); } else setSeenAt(Date.now()); }} data-testid="bell">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
        {unread > 0 && <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-red-600 px-1 text-center text-[11px] font-bold leading-5 text-white">{unread > 99 ? "99+" : unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-stone-200 bg-white shadow-xl" role="dialog" aria-label={t("Notifications")}>
          <div className="flex items-center justify-between border-b border-stone-200 px-3 py-2">
            <span className="text-sm font-semibold">{t("Notifications")}</span>
            {(feed?.unread ?? 0) > 0 && <button type="button" className="text-xs underline" onClick={async () => { await post({ read: "all" }); load(); }}>{t("Mark all read")}</button>}
          </div>
          {perm === "default" && (
            <div className="border-b border-stone-200 bg-stone-50 px-3 py-2 text-xs">
              {t("Get these as system notifications on this device, even when EDUCOM is in the background.")}{" "}
              <button type="button" className="font-semibold underline" onClick={allowSystem}>{t("Turn on")}</button>
            </div>
          )}
          {local.length > 0 && (
            <div className="border-b border-stone-200">
              <div className="flex items-center justify-between px-3 pt-2 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                <span>{t("On this device")}</span>
                <button type="button" className="font-normal normal-case underline" onClick={clearDeviceNotices}>{t("Clear")}</button>
              </div>
              <ul>
                {local.slice(0, 5).map((n) => (
                  <li key={n.id} className="flex items-start justify-between gap-2 px-3 py-2">
                    <span className="min-w-0">
                      <span className={`block text-sm font-medium ${n.tone === "warn" ? "text-amber-800" : ""}`}>{n.title}</span>
                      {n.body && <span className="block text-xs text-stone-600">{n.body}</span>}
                      <span className="block text-[11px] text-stone-500">{ago(n.at)}</span>
                    </span>
                    {n.action === "reload" && <button type="button" className="btn btn-sm shrink-0" onClick={reloadNow}>{t("Reload")}</button>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <ul className="max-h-96 overflow-y-auto">
            {!feed?.items.length && <li className="px-3 py-6 text-center text-sm text-stone-500">{t("Nothing yet.")}</li>}
            {feed?.items.map((i) => (
              <li key={i.id}>
                <button type="button" onClick={() => openItem(i)} className={`block w-full border-b border-stone-100 px-3 py-2 text-left hover:bg-stone-50 ${i.read ? "" : "bg-brand-50/60"}`}>
                  <span className="flex items-start gap-2">
                    {!i.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-600" aria-label={t("Unread")} />}
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{i.title}</span>
                      {i.body && <span className="block text-xs text-stone-600">{i.body}</span>}
                      <span className="block text-[11px] text-stone-500">{ago(i.createdAt)}</span>
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Link href="/notifications" onClick={() => setOpen(false)} className="block px-3 py-2 text-center text-xs underline">{t("All notifications")}</Link>
        </div>
      )}
      {upd && (
        <div role="status" className="fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-full bg-brand-700 py-2 pl-4 pr-2 text-sm font-medium text-white shadow-lg">
          {upd.title}
          <button type="button" className="rounded-full bg-white px-3 py-1 text-brand-800" onClick={reloadNow}>{t("Reload")}</button>
        </div>
      )}
      {(prompt || answer) && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/40 p-4" role="alertdialog" aria-modal="true" aria-labelledby="prompt-title">
          <div className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-5 shadow-2xl">
            {answer ? (<>
              <h2 id="prompt-title" className="text-lg font-semibold">{answer.ok ? t("Sign-in approved") : t("Sign-in blocked")}</h2>
              <p className="text-sm">{answer.message}</p>
              <div className="flex gap-2">
                {!answer.ok && <Link href="/account" className="btn btn-sm" onClick={() => setAnswer(null)}>{t("Change password")}</Link>}
                <button type="button" className="btn-secondary btn-sm" onClick={() => setAnswer(null)}>{t("Close")}</button>
              </div>
            </>) : prompt && (<>
              <h2 id="prompt-title" className="text-lg font-semibold">{t("Are you trying to sign in?")}</h2>
              <p className="text-sm text-stone-600">{prompt.device}{prompt.ip ? ` · ${prompt.ip}` : ""} · {ago(prompt.createdAt)}</p>
              <p className="text-sm">{t("If it's you, tap the number shown on the screen you're signing in on.")}</p>
              <div className="flex justify-center gap-3">
                {prompt.choices.map((n) => (
                  <button key={n} type="button" disabled={busy} onClick={() => decide(n)} className="h-16 w-16 rounded-full border-2 border-brand-600 text-2xl font-bold text-brand-700 hover:bg-brand-50 disabled:opacity-50" data-testid="prompt-choice">{n}</button>
                ))}
              </div>
              <button type="button" disabled={busy} onClick={() => decide("deny")} className="btn-secondary w-full">{t("No, it's not me")}</button>
            </>)}
          </div>
        </div>
      )}
    </div>
  );
}
