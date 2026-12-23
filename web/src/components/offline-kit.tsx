"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { deviceNotice } from "@/lib/device-notices";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";

/*
 * Offline support for the signed-in pages (see public/sw.js for the service worker that does the work):
 * - registers the service worker and tells it who is signed in, so pages and unsent changes never cross people;
 * - saves every page this person can open in the background, every 30 minutes while online;
 * - shows when you're offline and how old the page is, that changes are waiting, and when they've been sent.
 */

type Problem = { title: string; at: number; message: string };
type Status = {
  ready: boolean; online: boolean; savedAt: string | null; queued: number;
  warming: { saved: number; total: number } | null; lastWarm: number | null; pagesSaved: number;
};

const WARM_EVERY = 30 * 60 * 1000;
let state: Status = { ready: false, online: true, savedAt: null, queued: 0, warming: null, lastWarm: null, pagesSaved: 0 };
let pages: string[] = [];
let owner = "";
const subs = new Set<() => void>();
const set = (p: Partial<Status>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
export const useOffline = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state, () => state);

const warmKey = () => `educom.offline.warm.${owner}`;

/** Ask the service worker something and wait for its answer. */
export async function askWorker<T = Record<string, unknown>>(msg: Record<string, unknown>, onProgress?: (m: Record<string, unknown>) => void): Promise<T> {
  const reg = await navigator.serviceWorker.ready;
  const sw = reg.active;
  if (!sw) throw new Error("Offline support isn't ready yet.");
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = (e) => {
      if (e.data?.type === "progress") { onProgress?.(e.data); return; }
      resolve(e.data as T);
    };
    sw.postMessage(msg, [ch.port2]);
  });
}

/** Save every page this person can open, and what those pages need, on this device. */
let saving: Promise<{ saved: number; failed: number }> | null = null;
export function saveEverything(): Promise<{ saved: number; failed: number }> {
  // A save already running (started by this page or the Offline page) is shared, not skipped.
  if (saving) return saving;
  set({ warming: { saved: 0, total: pages.length } });
  saving = (async () => {
    try {
      const r = await askWorker<{ type: string; saved: number; failed: number }>({ type: "warm", pages }, (m) => set({ warming: { saved: Number(m.saved), total: Number(m.total) } }));
      const now = Date.now();
      localStorage.setItem(warmKey(), String(now));
      set({ lastWarm: now, pagesSaved: r.saved ?? 0 });
      return { saved: r.saved ?? 0, failed: r.failed ?? 0 };
    } finally {
      set({ warming: null });
      saving = null;
    }
  })();
  return saving;
}

async function ping(): Promise<boolean> {
  if (!navigator.onLine) return false;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch("/api/offline/ping", { cache: "no-store", signal: ctl.signal });
    clearTimeout(t);
    return r.ok;
  } catch {
    return false;
  }
}

const timeText = (iso: string) => {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay ? `at ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : `on ${d.toLocaleDateString([], { day: "numeric", month: "short" })} at ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
};
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export function OfflineKit({ owner: who, pages: list, enabled, embedded = false }: { owner: string; pages: string[]; enabled: boolean; embedded?: boolean }) {
  const t = useT();
  const s = useOffline();
  const path = usePathname();
  const router = useRouter();
  const [toast, setToast] = useState<{ text: string; tone: "ok" | "warn" } | null>(null);

  // Back online, changes sent or refused: also into the bell and, if allowed, a system notification.
  useEffect(() => {
    if (toast) deviceNotice({ title: toast.text, tone: toast.tone });
  }, [toast]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  // Start: register the worker, say who's signed in, check the connection, save everything if it's been a while.
  useEffect(() => {
    if (!enabled || !("serviceWorker" in navigator)) return;
    pages = list;
    owner = who;
    const meta = document.querySelector('meta[name="educom-saved-at"]')?.getAttribute("content") ?? null;
    set({ savedAt: meta && meta !== "none" ? meta : null, online: !meta && navigator.onLine, lastWarm: Number(localStorage.getItem(warmKey())) || null });
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const kept = sessionStorage.getItem("educom.offline.toast");
    if (kept && !meta) { sessionStorage.removeItem("educom.offline.toast"); setTimeout(() => { try { setToast(JSON.parse(kept)); } catch { /* ignore */ } }, 0); }

    const onMsg = (e: MessageEvent) => {
      const m = e.data ?? {};
      if (m.type === "queued") {
        set({ queued: m.count });
      } else if (m.type === "flushed") {
        set({ queued: m.count });
        const problems = (m.problems ?? []) as Problem[];
        const t = m.sent
          ? { text: `Back online. ${plural(m.sent, "change")} sent.${problems.length ? ` ${problems.length} couldn't be sent; see Offline.` : ""}`, tone: problems.length ? "warn" as const : "ok" as const }
          : problems.length ? { text: `${plural(problems.length, "change")} couldn't be sent; see Offline.`, tone: "warn" as const } : null;
        if (t) { setToast(t); sessionStorage.setItem("educom.offline.toast", JSON.stringify(t)); } // survives the reload below
        router.refresh();
      }
    };
    navigator.serviceWorker.addEventListener("message", onMsg);

    const check = async () => {
      const ok = await ping();
      if (!alive) return;
      const was = state.online;
      set({ online: ok });
      if (!ok && was) deviceNotice({ title: "You're offline", body: "Saved pages still open. Changes are kept on this device and sent when you're back online.", tone: "warn" });
      if (ok && !was) {
        await askWorker({ type: "flush" }).catch(() => {});
        // This page came from the device; load the live one now.
        if (state.savedAt) { location.reload(); return; }
        sessionStorage.removeItem("educom.offline.toast");
        setToast((t) => t ?? { text: "Back online.", tone: "ok" });
      }
      if (ok && !state.warming && (!state.lastWarm || Date.now() - state.lastWarm > WARM_EVERY)) saveEverything().catch(() => {});
      clearTimeout(timer);
      timer = setTimeout(check, ok ? 60_000 : 15_000);
    };

    (async () => {
      try {
        await navigator.serviceWorker.register("/sw.js", { scope: "/" });
        const r = await askWorker<{ changed: boolean }>({ type: "owner", owner: who, page: location.pathname, title: document.title });
        if (r.changed) { localStorage.removeItem(warmKey()); set({ lastWarm: null }); }
        const st = await askWorker<{ queued: unknown[]; pages: number }>({ type: "status" });
        set({ ready: true, queued: st.queued.length, pagesSaved: st.pages });
      } catch { /* offline support unavailable in this browser */ }
      check();
    })();

    const wake = () => { clearTimeout(timer); check(); };
    const goneOffline = () => set({ online: false });
    addEventListener("online", wake);
    addEventListener("offline", goneOffline);
    document.addEventListener("visibilitychange", wake);

    // Signing out needs the network; when it works, forget this person's saved pages and unsent changes.
    const onSubmit = (e: SubmitEvent) => {
      const f = e.target as HTMLFormElement | null;
      if (f?.dataset.offline !== "signout") return;
      if (!state.online) {
        e.preventDefault(); e.stopImmediatePropagation();
        setToast({ text: t("Signing out needs an internet connection."), tone: "warn" });
        return;
      }
      askWorker({ type: "wipe" }).catch(() => {});
      localStorage.removeItem(warmKey());
    };
    addEventListener("submit", onSubmit, true);

    return () => {
      alive = false;
      clearTimeout(timer);
      navigator.serviceWorker.removeEventListener("message", onMsg);
      removeEventListener("online", wake);
      removeEventListener("offline", goneOffline);
      document.removeEventListener("visibilitychange", wake);
      removeEventListener("submit", onSubmit, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, who]);

  // Label changes with the page they were made on ("Attendance", "Fees"...).
  useEffect(() => {
    if (!enabled || !state.ready) return;
    const t = setTimeout(() => askWorker({ type: "owner", owner: who, page: path, title: document.title.replace(/ · EDUCOM$/, "") }).catch(() => {}), 400);
    return () => clearTimeout(t);
  }, [path, enabled, who, s.ready]);

  if (!enabled) return null;
  const offline = !s.online;
  return (
    <>
      {offline && !embedded && (
        <div role="status" className="border-b border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 sm:px-6" data-testid="offline-banner">
          <b>{t("You're offline.")}</b>{" "}
          {s.savedAt ? fill(t("Showing what was saved %s. "), timeText(s.savedAt)) : t("Showing what's saved on this device. ")}
          {t("Changes you make are kept on this device and sent when you're back online.")}
          {s.queued > 0 && <> <b>{plural(s.queued, "change")} waiting.</b></>}
        </div>
      )}
      {!offline && s.queued > 0 && (
        <div role="status" className="border-b border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-800 sm:px-6">{t("Sending")}{" "}{plural(s.queued, "change")}{" "}{t("saved while you were offline…")}</div>
      )}
      {toast && (
        <div role="status" aria-live="polite" data-testid="offline-toast"
          className={`fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-full px-4 py-2 text-sm font-medium text-white shadow-lg ${toast.tone === "ok" ? "bg-brand-700" : "bg-amber-700"}`}>
          {toast.text}
        </div>
      )}
    </>
  );
}
