import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import type { AppNotificationFeed, AppOp, AppOpResult, AppPromptDecision, AppPromptStarted, AppPromptStatus, AppSignInResult, AppSnapshot } from "@educom/brain/app";
import { api, ApiError } from "./api";
import { data, secret } from "./storage";
import { useOnline } from "./net";
import { osNotify } from "./os-notify";

/*
 * Offline-first, the way a messaging app works:
 *  - The last snapshot of school data lives on the device, so every native screen opens with no connection.
 *  - Changes made offline (attendance, announcements) go into a queue on the device and show straight away.
 *  - When the connection comes back, the queue is sent in order, fresh data is fetched, and the person is told.
 */

export type Notice = { text: string; tone: "ok" | "warn" | "error" };
/** Something that happened on this device (back online, synced, update ready), listed under "On this device". */
export type DeviceNotice = { id: string; title: string; tone: "ok" | "warn" | "error"; at: string };
type Op = AppOp;
/** A change as a screen makes it; the store adds its id and time. */
export type NewOp = Op extends infer T ? (T extends Op ? Omit<T, "id" | "at"> : never) : never;

type Store = {
  ready: boolean;
  signedIn: boolean;
  needsCode: boolean;
  snap: AppSnapshot | null;
  outbox: Op[];
  /** The device has a connection and the server answered the last call. */
  online: boolean;
  syncing: boolean;
  notice: Notice | null;
  dismissNotice(): void;
  signIn(email: string, password: string): Promise<string | null>;
  verifyCode(code: string): Promise<string | null>;
  cancelCode(): void;
  signOut(): Promise<void>;
  refresh(): Promise<void>;
  queue(op: NewOp): Promise<void>;
  /** A one-time signed-in link to a website page, for modules the app shows as web pages. Needs a connection. */
  webLink(path: string): Promise<string>;
  switchSchool(id: string): Promise<void>;
  /** Notices from this device, newest first (kept on the device). */
  deviceNotices: DeviceNotice[];
  addDeviceNotice(title: string, tone?: DeviceNotice["tone"], system?: boolean): void;
  clearDeviceNotices(): void;
  /** Notifications and any sign-in waiting for an answer here (kept on the device for offline viewing). */
  feed: AppNotificationFeed | null;
  refreshFeed(): Promise<void>;
  markRead(ids: string[] | "all"): Promise<void>;
  decidePrompt(id: string, answer: number | "deny"): Promise<AppPromptDecision>;
  /** Signing in: ask the person's other devices "Is it you?" instead of typing a code. */
  startPrompt(): Promise<AppPromptStarted>;
  promptStatus(): Promise<AppPromptStatus["status"]>;
  finishPrompt(): Promise<void>;
  /** A signed-in call to the app API that needs a connection (e.g. two-step setup). Throws ApiError. */
  call<T>(path: string, body?: unknown): Promise<T>;
};

const Ctx = createContext<Store | null>(null);
export const useStore = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside StoreProvider");
  return s;
};

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Shows a queued change in the saved data at once, before the server has it. */
function applyLocally(snap: AppSnapshot | null, op: Op): AppSnapshot | null {
  if (!snap) return snap;
  if (op.type === "attendance.mark") {
    if (op.date !== snap.today) return snap;
    return { ...snap, registers: snap.registers.map((r) => r.streamId !== op.streamId ? r : { ...r, today: { ...r.today, ...Object.fromEntries(op.rows.map((x) => [x.studentId, x.status])) } }) };
  }
  return { ...snap, announcements: [{ id: `pending-${op.id}`, title: op.title, body: op.body, audience: op.audience, createdAt: op.at }, ...snap.announcements] };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const deviceOnline = useOnline();
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<string | null>(null);
  const [pending2fa, setPending2fa] = useState<string | null>(null);
  const [snap, setSnap] = useState<AppSnapshot | null>(null);
  const [outbox, setOutbox] = useState<Op[]>([]);
  const [reachable, setReachable] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [feed, setFeed] = useState<AppNotificationFeed | null>(null);
  const [deviceNotices, setDeviceNotices] = useState<DeviceNotice[]>([]);
  const addDeviceNotice = useCallback((title: string, tone: DeviceNotice["tone"] = "ok", system = true) => {
    setDeviceNotices((cur) => {
      if (cur.some((x) => x.title === title && Date.now() - new Date(x.at).getTime() < 60_000)) return cur;
      const next = [{ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, title, tone, at: new Date().toISOString() }, ...cur].slice(0, 20);
      data.set("device-notices", next);
      if (system) osNotify("EDUCOM", title);
      return next;
    });
  }, []);
  const online = deviceOnline && reachable;

  const sessionRef = useRef(session); sessionRef.current = session;
  const outboxRef = useRef(outbox); outboxRef.current = outbox;
  const busy = useRef(false);

  // Load what's saved on the device.
  useEffect(() => {
    (async () => {
      // Whatever can't be read starts empty: the app must always open, even if the device's storage misbehaves.
      const safe = <T,>(p: Promise<T | null>) => p.catch(() => null);
      const [s, sn, ob, fd, dn] = await Promise.all([safe(secret.get()), safe(data.get<AppSnapshot>("snapshot")), safe(data.get<Op[]>("outbox")), safe(data.get<AppNotificationFeed>("notifications")), safe(data.get<DeviceNotice[]>("device-notices"))]);
      setDeviceNotices(dn ?? []);
      setFeed(fd ? { ...fd, prompt: null } : null);
      setSession(s);
      setSnap(sn);
      setOutbox(ob ?? []);
      setReady(true);
    })();
  }, []);

  const saveOutbox = useCallback(async (ob: Op[]) => { outboxRef.current = ob; setOutbox(ob); await data.set("outbox", ob); }, []);
  const saveSnap = useCallback(async (sn: AppSnapshot | null) => { setSnap(sn); await data.set("snapshot", sn); }, []);

  const signedOutByServer = useCallback(async () => {
    await secret.set(null);
    setSession(null);
    // Keep the saved data and the queue: they go through once the person signs in again.
    setNotice({ text: outboxRef.current.length ? `Please sign in again. ${plural(outboxRef.current.length, "change")} will sync after you do.` : "Please sign in again.", tone: "warn" });
  }, []);

  /** Sends queued changes, then fetches fresh data. Returns how many changes were accepted. */
  const sync = useCallback(async (): Promise<{ sent: number; refused: AppOpResult[] } | null> => {
    const s = sessionRef.current;
    if (!s || busy.current) return null;
    busy.current = true;
    setSyncing(true);
    try {
      let sent = 0;
      const refused: AppOpResult[] = [];
      const ops = outboxRef.current;
      if (ops.length) {
        const { results } = await api<{ results: AppOpResult[] }>("sync", { method: "POST", body: { ops }, session: s, timeoutMs: 60_000 });
        const done = new Set(results.map((r) => r.id));
        sent = results.filter((r) => r.ok).length;
        refused.push(...results.filter((r) => !r.ok));
        // Anything the server answered is finished (accepted or refused); only unanswered changes stay queued.
        await saveOutbox(outboxRef.current.filter((o) => !done.has(o.id)));
      }
      const fresh = await api<AppSnapshot>("snapshot", { session: s, timeoutMs: 30_000 });
      // Changes made while this was loading still show.
      await saveSnap(outboxRef.current.reduce(applyLocally, fresh));
      setReachable(true);
      return { sent, refused };
    } catch (e) {
      if (e instanceof ApiError && e.signedOut) await signedOutByServer();
      else if (e instanceof ApiError && e.offline) setReachable(false);
      else if (e instanceof Error) setNotice({ text: e.message, tone: "error" });
      return null;
    } finally {
      busy.current = false;
      setSyncing(false);
    }
  }, [saveOutbox, saveSnap, signedOutByServer]);

  // Sync when signed in and online; tell the person when they're back online.
  const wasOnline = useRef(true);
  useEffect(() => {
    if (!ready || !session) return;
    if (!deviceOnline) { wasOnline.current = false; return; }
    const cameBack = !wasOnline.current;
    wasOnline.current = true;
    sync().then((r) => {
      if (!r) return;
      if (r.refused.length) setNotice({ text: `${plural(r.refused.length, "change")} couldn't be saved: ${r.refused.map((x) => x.message).join(" ")}`, tone: "error" });
      else if (cameBack || r.sent) setNotice({ text: `${cameBack ? "Back online. " : ""}${r.sent ? `${plural(r.sent, "change")} synced.` : "Everything is up to date."}`, tone: "ok" });
    });
  }, [ready, session, deviceOnline, sync]);

  // While online, keep data fresh: every 2 minutes, and whenever the app comes back to the front.
  useEffect(() => {
    if (!session || !deviceOnline) return;
    const t = setInterval(() => { sync(); }, 120_000);
    const sub = AppState.addEventListener("change", (st) => { if (st === "active") sync(); });
    return () => { clearInterval(t); sub.remove(); };
  }, [session, deviceOnline, sync]);

  // When the server was unreachable, try again every 20 seconds.
  useEffect(() => {
    if (reachable || !deviceOnline || !session) return;
    const t = setInterval(async () => {
      const r = await sync();
      if (r) setNotice({ text: `Back online. ${r.sent ? `${plural(r.sent, "change")} synced.` : "Everything is up to date."}`, tone: "ok" });
    }, 20_000);
    return () => clearInterval(t);
  }, [reachable, deviceOnline, session, sync]);

  // Notifications: every 15 seconds while the app is open and online, every 4 while a sign-in waits for an answer.
  const refreshFeed = useCallback(async () => {
    const s = sessionRef.current;
    if (!s) return;
    try {
      const f = await api<AppNotificationFeed>("notifications", { session: s, timeoutMs: 15_000 });
      const told = (await data.get<string[]>("notified")) ?? [];
      const fresh = f.items.filter((i) => !i.read && !told.includes(i.id) && Date.now() - new Date(i.createdAt).getTime() < 15 * 60_000 && i.kind !== "sign_in_prompt");
      if (f.prompt && !told.includes(f.prompt.id)) { osNotify("Are you trying to sign in?", `${f.prompt.device}. Open EDUCOM to answer.`); told.push(f.prompt.id); }
      for (const i of fresh.slice(0, 3)) osNotify(i.title, i.body);
      if (fresh.length || f.prompt) await data.set("notified", [...told, ...fresh.map((i) => i.id)].slice(-200));
      setFeed(f);
      await data.set("notifications", { ...f, prompt: null });
    } catch (e) {
      if (e instanceof ApiError && e.signedOut) await signedOutByServer();
    }
  }, [signedOutByServer]);
  const promptWaiting = !!feed?.prompt;
  useEffect(() => {
    if (!session || !deviceOnline) return;
    refreshFeed();
    let active = AppState.currentState !== "background";
    const t = setInterval(() => { if (active) refreshFeed(); }, promptWaiting ? 4000 : 15_000);
    const sub = AppState.addEventListener("change", (st) => { active = st === "active"; if (active) refreshFeed(); });
    return () => { clearInterval(t); sub.remove(); };
  }, [session, deviceOnline, promptWaiting, refreshFeed]);

  // Back online, synced, refused: also listed under "On this device" (and a system notification where allowed).
  useEffect(() => {
    if (notice && /back online|synced|couldn't be saved|sign in again/i.test(notice.text)) addDeviceNotice(notice.text, notice.tone);
  }, [notice, addDeviceNotice]);
  useEffect(() => {
    if (ready && !deviceOnline) addDeviceNotice("You're offline. The app keeps working; changes sync when you're back online.", "warn", false);
  }, [ready, deviceOnline, addDeviceNotice]);

  // Notices fade after a few seconds (errors stay until dismissed).
  useEffect(() => {
    if (!notice || notice.tone === "error") return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const finishSignIn = useCallback(async (s: string) => {
    await secret.set(s);
    setPending2fa(null);
    // A different person on this device starts clean.
    const fresh = await api<AppSnapshot>("snapshot", { session: s });
    if (snap && snap.user.id !== fresh.user.id) await saveOutbox([]);
    await saveSnap(fresh);
    setReachable(true);
    setSession(s);
  }, [snap, saveOutbox, saveSnap]);

  const store = useMemo<Store>(() => ({
    ready,
    signedIn: !!session,
    needsCode: !!pending2fa,
    snap,
    outbox,
    online,
    syncing,
    notice,
    dismissNotice: () => setNotice(null),
    async signIn(email, password) {
      try {
        const r = await api<AppSignInResult>("sign-in", { method: "POST", body: { email: email.trim(), password } });
        if (r.step === "code") { setPending2fa(r.session); return null; }
        await finishSignIn(r.session);
        return null;
      } catch (e) {
        return e instanceof Error ? e.message : "Sign-in failed.";
      }
    },
    async verifyCode(code) {
      try {
        const r = await api<AppSignInResult>("two-factor", { method: "POST", body: { code }, session: pending2fa });
        await finishSignIn(r.session);
        return null;
      } catch (e) {
        return e instanceof Error ? e.message : "That code didn't work.";
      }
    },
    cancelCode: () => setPending2fa(null),
    async signOut() {
      const s = sessionRef.current;
      if (s) await api("sign-out", { method: "POST", body: {}, session: s }).catch(() => null);
      await secret.set(null);
      await saveOutbox([]);
      await saveSnap(null);
      await data.set("notifications", null);
      setFeed(null);
      setSession(null);
    },
    refresh: async () => { await sync(); },
    async queue(partial) {
      const op = { ...partial, id: newId(), at: new Date().toISOString() } as Op;
      await saveOutbox([...outboxRef.current, op]);
      setSnap((cur) => {
        const next = applyLocally(cur, op);
        data.set("snapshot", next);
        return next;
      });
      if (!online) { setNotice({ text: "Saved on this device. It will sync when you're back online.", tone: "warn" }); return; }
      const r = await sync();
      if (r?.refused.length) setNotice({ text: r.refused.map((x) => x.message).join(" "), tone: "error" });
      else if (r) setNotice({ text: r.sent ? "Saved." : "Saved on this device. It will sync when you're back online.", tone: r.sent ? "ok" : "warn" });
      else setNotice({ text: "Saved on this device. It will sync when you're back online.", tone: "warn" });
    },
    async webLink(path) {
      const r = await api<{ url: string }>("handoff", { method: "POST", body: { to: path }, session: sessionRef.current });
      return r.url;
    },
    async switchSchool(id) {
      await api("school", { method: "POST", body: { schoolId: id }, session: sessionRef.current });
      await sync();
    },
    feed,
    refreshFeed,
    deviceNotices,
    addDeviceNotice,
    clearDeviceNotices: () => { setDeviceNotices([]); data.set("device-notices", null); },
    async markRead(ids) {
      setFeed((f) => f && { ...f, unread: ids === "all" ? 0 : Math.max(0, f.unread - f.items.filter((i) => !i.read && ids.includes(i.id)).length), items: f.items.map((i) => ids === "all" || ids.includes(i.id) ? { ...i, read: true } : i) });
      await api("notifications/read", { method: "POST", body: { read: ids }, session: sessionRef.current }).catch(() => null);
    },
    async decidePrompt(id, answer) {
      const r = await api<AppPromptDecision>("prompt/decide", { method: "POST", body: { prompt: id, answer }, session: sessionRef.current });
      await refreshFeed();
      return r;
    },
    startPrompt: () => api<AppPromptStarted>("prompt/start", { method: "POST", body: {}, session: pending2fa }),
    promptStatus: async () => (await api<AppPromptStatus>("prompt/status", { method: "POST", body: {}, session: pending2fa })).status,
    async finishPrompt() {
      const r = await api<AppSignInResult>("prompt/finish", { method: "POST", body: {}, session: pending2fa });
      await finishSignIn(r.session);
    },
    call: <T,>(path: string, body: unknown = {}) => api<T>(path, { method: "POST", body, session: sessionRef.current }),
  }), [ready, session, pending2fa, snap, outbox, online, syncing, notice, feed, refreshFeed, deviceNotices, addDeviceNotice, finishSignIn, saveOutbox, saveSnap, sync]);

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}
