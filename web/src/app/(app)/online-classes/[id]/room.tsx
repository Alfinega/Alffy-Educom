"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useOffline } from "@/components/offline-kit";
import { LessonLink, type Kind, type LinkHealth, type Post } from "./rtc";
import { Whiteboard, replay, type Stroke } from "./whiteboard";
import { canRecord, LessonRecorder } from "./recorder";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";

type Reported = { kbps: number; loss: number; rtt: number | null; sound: boolean; video: boolean; screen: boolean; mb: number; mode: string; mic?: number };
type Person = { userId: string; name: string; role: string; handUp: string | null; canSpeak: boolean; sessionId: string | null; tracks: { name: string; kind: Kind }[]; room: number | null; health: Reported | null };
type Message = { id: number; userId: string; name: string; body: string; at: string; hidden: boolean };
type State = {
  lesson: { status: string; chatOn: boolean; openMic: boolean; startedAt: string | null; minutes: number; waitingRoom: boolean; meeting: boolean; breakouts: string[] | null; recording?: boolean };
  me: { userId: string; host: boolean; canSpeak: boolean; canVideo: boolean; handUp: boolean; joined: boolean; waiting: boolean; room: number | null };
  people: Person[];
  waiting: { userId: string; name: string }[];
  messages: Message[];
  hidden: number[];
  strokes: { id: number; data: Stroke }[];
  removed?: boolean;
};
type Mode = "audio" | "low" | "normal";

const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: "audio", label: "Sound only", hint: "about 15 MB an hour" },
  { id: "low", label: "Low video", hint: "about 80 MB an hour" },
  { id: "normal", label: "Normal video", hint: "about 250 MB an hour" },
];
const BEAT_MS = 3000;
const HEALTH_MS = 2000;
/** Is this track's data arriving or leaving right now? Screens that don't change send very little. */
const flowing = (f: { kbps: number; fps: number | null } | undefined, min = 4) => !!f && (f.kbps >= min || (f.fps ?? 0) > 0);

class ApiError extends Error {
  constructor(message: string, readonly code?: string) { super(message); }
}

/** The live lesson: teacher's video or screen, the whiteboard, chat, people and hands up. */
export function Room({ classId, host, videoReady, forChild, meeting = false, canRecordHere = false, recordingNow = false, keepDays = 0 }: {
  classId: string; host: boolean; videoReady: boolean; forChild: boolean; meeting?: boolean;
  /** Recording is switched on for this school (C-EDU-125). False everywhere until EDUCOM and the school switch it on. */
  canRecordHere?: boolean; recordingNow?: boolean; keepDays?: number;
}) {
  const t = useT();
  const router = useRouter();
  const { online } = useOffline();
  const url = `/api/online-classes/${classId}`;
  const post: Post = useCallback(async (body) => {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
    const j = await res.json().catch(() => ({ error: "No answer from EDUCOM." }));
    if (!res.ok) throw new ApiError(j.error ?? "Something went wrong.", j.code);
    return j;
  }, [url]);

  const [joined, setJoined] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [state, setState] = useState<State | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  // The board's log as the room sent it, plus the teacher's own steps not yet saved (negative ids).
  const [log, setLog] = useState<{ id: number; data: Stroke }[]>([]);
  const board_ = useMemo(() => replay(log.map((e) => e.data)), [log]);
  const tempId = useRef(-1);
  const pending = useRef(0);
  const boardQueue = useRef<Promise<unknown>>(Promise.resolve());
  const [mode, setMode] = useState<Mode>("low");
  const [stage, setStage] = useState<"teacher" | "board">("teacher");
  const stageBox = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState<"off" | "native" | "fill">("off");
  useEffect(() => {
    const left = () => { if (!document.fullscreenElement) setFull((f) => (f === "native" ? "off" : f)); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setFull((f) => (f === "fill" ? "off" : f)); };
    document.addEventListener("fullscreenchange", left);
    window.addEventListener("keydown", esc);
    return () => { document.removeEventListener("fullscreenchange", left); window.removeEventListener("keydown", esc); };
  }, []);
  // While filling the window, the page behind must not scroll.
  useEffect(() => {
    if (full !== "fill") return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [full]);
  const stagePicked = useRef(false);
  const [tab, setTab] = useState<"chat" | "people" | "rooms">("chat");
  const roomRef = useRef<number | null | undefined>(undefined);
  const canVideoRef = useRef(false);
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [, bump] = useState(0);
  // The connection lives in a ref for handlers and in state for drawing.
  const linkRef = useRef<LessonLink | null>(null);
  const [link, setLinkState] = useState<LessonLink | null>(null);
  const setLink = (l: LessonLink | null) => { linkRef.current = l; setLinkState(l); };
  const local = useRef<{ audio?: MediaStreamTrack; video?: MediaStreamTrack; screen?: MediaStreamTrack }>({});
  const [mine, setMine] = useState<{ video?: MediaStreamTrack; screen?: MediaStreamTrack }>({});
  const since = useRef({ msg: 0, stroke: 0 });
  const [health, setHealth] = useState<LinkHealth | null>(null);
  const healthRef = useRef<LinkHealth | null>(null);
  const [boardAt, setBoardAt] = useState(0);
  // The whiteboard light blinks for a few seconds after new drawing arrives.
  const [boardBusy, setBoardBusy] = useState(false);
  useEffect(() => {
    if (!boardAt) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a timed light, driven by new strokes
    setBoardBusy(true);
    const tv = setTimeout(() => setBoardBusy(false), 4000);
    return () => clearTimeout(tv);
  }, [boardAt]);

  useEffect(() => {
    const saved = localStorage.getItem("educom.lesson.mode") as Mode | null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the saved choice exists only on the device
    if (saved && MODES.some((m) => m.id === saved)) setMode(saved);
  }, []);

  /** Folds one answer from the room into what is on screen. */
  const take = useCallback((s: State) => {
    if (s.removed) { setError(t("The teacher has removed you from this lesson.")); setJoined(false); linkRef.current?.close(); setLink(null); return; }
    setState(s);
    canVideoRef.current = !!s.me.canVideo;
    // Moving between the main room and a breakout room: that room's chat replaces the one on screen.
    if (roomRef.current !== undefined && roomRef.current !== s.me.room && !s.me.waiting) {
      setMessages([]); since.current.msg = 0;
      setNote(s.me.room ? fill(t("You're in %s."), s.lesson.breakouts?.[s.me.room - 1] ?? `Room ${s.me.room}`) : t("You're back in the main room."));
    }
    roomRef.current = s.me.waiting ? undefined : s.me.room;
    if (s.messages.length || s.hidden.length) {
      setMessages((m) => [...m.filter((x) => !s.hidden.includes(x.id)), ...s.messages.filter((x) => !m.some((y) => y.id === x.id))].slice(-300));
      since.current.msg = Math.max(since.current.msg, ...s.messages.map((x) => x.id));
    }
    // While the teacher's own steps are still saving, their rows wait for the next check-in, so none is counted twice.
    if (s.strokes.length && !(host && pending.current > 0)) {
      setLog((old) => {
        const have = new Set(old.map((e) => e.id));
        return [...old, ...s.strokes.filter((x) => !have.has(x.id))];
      });
      since.current.stroke = Math.max(since.current.stroke, ...s.strokes.map((x) => x.id));
      setBoardAt((n) => n + 1);
      if (!stagePicked.current && !host) setStage("board"); // follow the teacher to the board until the student picks

    }
    if (s.lesson.status !== "live") router.refresh();
  }, [host, router, t]);

  /** The short summary of this device's connection that goes to the room with each check-in. */
  const modeRef = useRef(mode);
  useEffect(() => { modeRef.current = mode; }, [mode]);
  function report() {
    const h = healthRef.current;
    if (!h) return undefined;
    const r = Math.round;
    // A teacher reports what they send; a student what reaches them from the teacher.
    const f = host ? h.sending : h.receiving;
    return {
      kbps: r(host ? h.outKbps : h.inKbps), loss: r(h.inLossPct * 10) / 10, rtt: h.rttMs, mb: r(h.usedMB * 10) / 10,
      sound: flowing(f.audio, 1), video: flowing(f.video), screen: flowing(f.screen, 1), mode: host ? "teacher" : modeRef.current,
      ...(host && h.micLevel != null ? { mic: r(h.micLevel * 100) / 100 } : {}),
    };
  }

  /* ── The video connection, and building a new one when it drops ── */

  const ice = useRef<RTCIceServer[]>([]);
  const retries = useRef(0);
  const rebuilding = useRef(false);
  function newLink() {
    return new LessonLink(post, ice.current, () => bump((n) => n + 1), () => void rebuild());
  }
  /**
   * The connection died (network change, phone asleep, the video service dropped it). Start a new one and send
   * what was being sent; what to receive is asked for again at the next check-in. Waits longer after each try.
   */
  async function rebuild() {
    if (rebuilding.current || !linkRef.current) return;
    rebuilding.current = true;
    setNote(t("The video connection dropped. Reconnecting…"));
    linkRef.current.close(true);
    await new Promise((r) => setTimeout(r, Math.min(15_000, 1000 * 2 ** retries.current++)));
    try {
      if (!linkRef.current) return; // left meanwhile
      const l = newLink();
      l.carried = healthRef.current?.usedMB ?? 0;
      setLink(l);
      const send: [Kind, MediaStreamTrack | undefined][] = [["audio", local.current.audio], ["video", local.current.video], ["screen", local.current.screen]];
      for (const [kind, tv] of send) if (tv && tv.readyState === "live" && (host || kind === "audio" || (kind === "video" && canVideoRef.current))) await l.publish(kind, tv);
      setNote(null);
    } catch {
      setNote(t("Still reconnecting the video…"));
    } finally {
      rebuilding.current = false;
    }
  }

  /**
   * The teacher's board steps show at once and are saved one after another, so the room keeps them in the
   * same order (a quick undo must never land before the stroke it takes back).
   */
  const boardStep = (data: Stroke) => {
    const { kind, ...rest } = data;
    const body = { op: kind === "pen" ? "stroke" : kind, ...rest };
    const tv = tempId.current--;
    setLog((x) => [...x, { id: tv, data }]);
    setBoardAt((n) => n + 1);
    pending.current++;
    boardQueue.current = boardQueue.current.then(() => post<{ id: number }>(body)).finally(() => { pending.current--; }).then(
      (j) => setLog((x) => (x.some((e) => e.id === j.id) ? x.filter((e) => e.id !== tv) : x.map((e) => (e.id === tv ? { ...e, id: j.id } : e)))),
      (e: Error) => { setLog((x) => x.filter((e2) => e2.id !== tv)); setNote(e.message); },
    );
  };

  /* ── Joining and leaving ── */

  const join = async () => {
    setJoining(true); setError(null);
    try {
      const r = await post<State & { video: boolean; iceServers: RTCIceServer[] }>({ op: "join" });
      since.current = { msg: 0, stroke: 0 };
      setMessages([]); setLog([]);
      take(r);
      setJoined(true);
      if (r.video && typeof RTCPeerConnection !== "undefined") {
        ice.current = r.iceServers;
        setLink(newLink());
        if (host) await startHostMedia();
      } else if (r.video) setNote(t("This device can't play live video. Chat, whiteboard and hands up still work."));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Couldn't join."));
    } finally {
      setJoining(false);
    }
  };

  const leave = useCallback((beacon = false) => {
    linkRef.current?.close(); linkRef.current = null; setLinkState(null);
    Object.values(local.current).forEach((tv) => tv?.stop());
    local.current = {}; setMine({});
    setMicOn(false); setCamOn(false); setSharing(false);
    const body = JSON.stringify({ op: "leave" });
    if (beacon && navigator.sendBeacon) navigator.sendBeacon(url, new Blob([body], { type: "application/json" }));
    else void post({ op: "leave" }).catch(() => undefined);
  }, [post, url]);

  useEffect(() => {
    if (!joined) return;
    const bye = () => leave(true);
    window.addEventListener("pagehide", bye);
    return () => { window.removeEventListener("pagehide", bye); leave(true); };
  }, [joined, leave]);

  // Check in every few seconds: keeps attendance counting and brings new chat, hands and strokes.
  useEffect(() => {
    if (!joined || !online) return;
    let stop = false;
    const tick = async () => {
      try { take(await post<State>({ op: "beat", msg: since.current.msg, stroke: since.current.stroke, health: report() })); setNote((n) => (n?.startsWith("Connection") ? null : n)); }
      catch (e) { if (!stop) setNote(e instanceof ApiError ? e.message : t("Connection is weak. Still trying…")); }
    };
    void tick();
    const tv = setInterval(tick, BEAT_MS);
    return () => { stop = true; clearInterval(tv); };
    // report() reads refs only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joined, online, post, take]);

  // Measure the connection every couple of seconds, for the health bar and for the teacher's view of students.
  useEffect(() => {
    if (!link) return;
    let stop = false;
    const measure = async () => {
      try {
        const h = await link.health();
        if (stop) return;
        healthRef.current = h; setHealth(h);
        // A picture that stopped arriving is dropped here and asked for again at the next check-in.
        const stalled = link.stalled();
        if (stalled.length) { console.info("[lesson] asking again for", stalled.join(", ")); await link.unpull(stalled); }
      } catch { /* closed */ }
    };
    void measure();
    const tv = setInterval(measure, HEALTH_MS);
    return () => { stop = true; clearInterval(tv); healthRef.current = null; setHealth(null); };
  }, [link]);

  /* ── The teacher's camera, microphone and screen ── */

  async function startHostMedia() {
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 20, max: 24 } },
      });
      const [a] = media.getAudioTracks(), [v] = media.getVideoTracks();
      local.current.audio = a; local.current.video = v; setMine((m) => ({ ...m, video: v }));
      if (v) v.contentHint = "motion";
      if (a) { await linkRef.current?.publish("audio", a); setMicOn(true); }
      if (v) { await linkRef.current?.publish("video", v); setCamOn(true); }
    } catch {
      // No camera (or it's busy): start with the microphone alone, so the class can still hear the teacher.
      try {
        const [a] = (await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })).getAudioTracks();
        local.current.audio = a; await linkRef.current?.publish("audio", a); setMicOn(true);
        setNote(t("Your camera isn't available, so the class can hear you but not see you. Press the camera button to try again."));
      } catch {
        setNote(t("Your camera or microphone isn't available. Allow EDUCOM to use them, then press the buttons below to try again."));
      }
    }
  }

  const toggleMic = async () => {
    try {
      if (host) {
        if (!local.current.audio) {
          const [a] = (await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })).getAudioTracks();
          local.current.audio = a; await linkRef.current?.publish("audio", a); setMicOn(true); return;
        }
        local.current.audio.enabled = !micOn; setMicOn(!micOn); return;
      }
      // Students: the microphone is only sent while it is on, and only once the teacher has allowed it.
      if (micOn) { await linkRef.current?.unpublish("audio"); local.current.audio = undefined; setMicOn(false); return; }
      const [a] = (await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })).getAudioTracks();
      local.current.audio = a;
      await linkRef.current?.publish("audio", a);
      setMicOn(true);
    } catch (e) {
      setNote(e instanceof ApiError ? e.message : t("Your microphone isn't available. Allow EDUCOM to use it and try again."));
    }
  };

  const toggleCam = async () => {
    try {
      if (!local.current.video) {
        const [v] = (await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 20 } } })).getVideoTracks();
        local.current.video = v; setMine((m) => ({ ...m, video: v })); await linkRef.current?.publish("video", v); setCamOn(true); return;
      }
      local.current.video.enabled = !camOn; setCamOn(!camOn);
    } catch { setNote(t("Your camera isn't available. Allow EDUCOM to use it and try again.")); }
  };

  const canShare = typeof navigator !== "undefined" && !!navigator.mediaDevices && "getDisplayMedia" in navigator.mediaDevices;
  const toggleShare = async () => {
    if (sharing) { await linkRef.current?.unpublish("screen"); local.current.screen = undefined; setMine((m) => ({ ...m, screen: undefined })); setSharing(false); return; }
    try {
      const [sTrack] = (await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { max: 5 } }, audio: false })).getVideoTracks();
      sTrack.contentHint = "detail";
      sTrack.addEventListener("ended", () => { void linkRef.current?.unpublish("screen"); local.current.screen = undefined; setMine((m) => ({ ...m, screen: undefined })); setSharing(false); });
      local.current.screen = sTrack; setMine((m) => ({ ...m, screen: sTrack }));
      await linkRef.current?.publish("screen", sTrack);
      setSharing(true);
    } catch { /* the person closed the picker */ }
  };

  // A student whose turn to speak is taken away stops sending sound at once.
  useEffect(() => {
    if (!host && micOn && state && !state.me.canSpeak) {
      void linkRef.current?.unpublish("audio"); local.current.audio = undefined;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reacting to the teacher's change from the server
      setMicOn(false);
      setNote(t("The teacher has turned your microphone off."));
    }
  }, [host, micOn, state, t]);

  const refresh = () => post<State>({ op: "beat", msg: since.current.msg, stroke: since.current.stroke }).then(take);
  const toggleHand = () => void post({ op: "hand", up: !state?.me.handUp }).then(refresh).catch((e) => setNote(e.message));

  /* ── Recording the teacher's own side (C-EDU-125). Nothing below runs unless recording is switched on. ── */

  const recorder = useRef<LessonRecorder | null>(null);
  const [recStep, setRecStep] = useState<"off" | "asking" | "starting" | "on">("off");
  const groups = useRef(false);
  const sendingNow = useRef({ mic: false, cam: false });
  useEffect(() => { sendingNow.current = { mic: micOn, cam: camOn }; }, [micOn, camOn]);
  useEffect(() => { groups.current = !!state?.lesson.breakouts; }, [state]);
  // However the lesson ends for the teacher (they leave, it ends, they go to another page), the recording is finished and saved.
  useEffect(() => { if (!joined) { void recorder.current?.stop(); } }, [joined]);
  useEffect(() => () => { void recorder.current?.stop(); }, []);
  const startRecording = async () => {
    setRecStep("starting");
    const r = new LessonRecorder(`${url}/recording`, () => ({
      // Exactly what the buttons say is on: a microphone or camera shown as off is not recorded either.
      audio: sendingNow.current.mic ? local.current.audio : undefined, video: sendingNow.current.cam ? local.current.video : undefined, screen: local.current.screen, board: stageBox.current?.querySelector<HTMLCanvasElement>("canvas[data-tool]"), paused: groups.current,
    }), (why) => {
      recorder.current = null; setRecStep("off");
      if (why) setNote(why === "connection" ? t("Recording stopped because the connection was too weak. What was saved so far is kept.") : why === "error" ? t("Recording stopped. What was saved so far is kept.") : t(why));
    });
    recorder.current = r;
    try { await r.start(); setRecStep("on"); void refresh(); }
    catch (e) { recorder.current = null; void r.stop(); setRecStep("off"); setNote(e instanceof Error ? t(e.message) : t("Something went wrong. Try again.")); }
  };

  /* ── What to receive ── */

  const teacher = state?.people.find((p) => p.role === "host" && p.tracks.some((tv) => tv.kind !== "audio")) ?? state?.people.find((p) => p.role === "host");
  useEffect(() => {
    const l = link;
    if (!l || !state) return;
    const want = state.people.filter((p) => p.userId !== state.me.userId && p.sessionId).flatMap((p) =>
      p.tracks.filter((tv) => tv.kind === "audio" || mode !== "audio").map((tv) => ({ sessionId: p.sessionId!, trackName: tv.name, kind: tv.kind, rid: tv.kind === "video" ? (mode === "normal" ? "h" as const : "q" as const) : undefined })));
    const names = new Set(want.map((w) => w.trackName));
    void l.unpull([...l.remote.keys()].filter((n) => !names.has(n))).catch(() => undefined);
    void l.pull(want).catch(() => setNote(t("Couldn't receive the lesson's video or sound. Retrying…")));
  }, [state, mode, link, t]);

  const changeMode = (m: Mode) => {
    setMode(m); localStorage.setItem("educom.lesson.mode", m);
    if (m !== "audio") void linkRef.current?.layer(m === "normal" ? "h" : "q").catch(() => undefined);
  };

  /* ── Drawing ── */

  const remote = link ? [...link.remote.values()] : [];
  const screenTrack = remote.find((r) => r.kind === "screen")?.track ?? (host ? mine.screen : undefined);
  const camTrack = remote.find((r) => r.kind === "video" && teacher?.tracks.some((tv) => tv.name === r.trackName))?.track ?? (host ? mine.video : undefined);
  const audioTracks = remote.filter((r) => r.kind === "audio").map((r) => r.track);
  const hands = (state?.people ?? []).filter((p) => p.handUp).sort((a, b) => a.handUp!.localeCompare(b.handUp!));
  const others = (state?.people ?? []).length;

  if (!online) {
    return <div className="card"><p className="font-medium">{t("Live lessons need an internet connection.")}</p><p className="muted text-sm">{t("You're offline. This page will reconnect when you're back online. The schedule is still saved on this device.")}</p></div>;
  }

  if (!joined) {
    return (
      <div className="card space-y-3">
        <p className="font-medium">{host ? t("Your lesson is live.") : t("The lesson is live.")}</p>
        {recordingNow && !host && <p className="text-sm text-red-700" data-testid="recording-notice">{t("This lesson is being recorded: only the teacher's camera, screen, whiteboard and voice.")}</p>}
        {forChild && <p className="text-sm">{t("You're joining for your child. Their time in the lesson counts towards their attendance.")}</p>}
        {!videoReady && <p className="text-xs text-amber-700">{t("Video and sound aren't set up on this server yet; chat, whiteboard and hands up still work.")}</p>}
        {!host && (
          <fieldset className="space-y-1"><legend className="label">{t("How much data to use")}</legend>
            <div className="flex flex-wrap gap-2">{MODES.map((m) => (
              <label key={m.id} className={`cursor-pointer rounded-lg border px-3 py-2 text-sm ${mode === m.id ? "border-brand-500 bg-brand-50" : "border-stone-300"}`}>
                <input type="radio" name="mode" className="sr-only" checked={mode === m.id} onChange={() => changeMode(m.id)} />{m.label}<span className="block text-xs text-stone-500">{m.hint}</span>
              </label>))}</div>
          </fieldset>
        )}
        <button type="button" className="btn" onClick={join} disabled={joining} data-testid="join-lesson">{joining ? t("Joining…") : host ? t("Go into the lesson") : t("Join the lesson")}</button>
        {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
      </div>
    );
  }

  /**
   * Full screen: the browser's own full screen where it works; inside the apps (and where the browser says no)
   * the lesson simply fills the window, which looks the same.
   */
  const toggleFull = async () => {
    if (full !== "off") {
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
      setFull("off");
      return;
    }
    const el = stageBox.current;
    const inApp = document.cookie.split("; ").includes("educom_app=1");
    if (el && !inApp && el.requestFullscreen) {
      try {
        await el.requestFullscreen({ navigationUI: "hide" });
        setFull("native");
        // Phones turn sideways for a wider picture, where they allow it.
        const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
        o?.lock?.("landscape").catch(() => undefined);
        return;
      } catch { /* fall back to filling the window */ }
    }
    setFull("fill");
  };
  const fullBtn = (
    <button type="button" onClick={toggleFull} className="rounded-md border border-stone-300 px-2 py-1 text-sm" data-testid="lesson-fullscreen"
      aria-pressed={full !== "off"} title={full !== "off" ? t("Leave full screen (Esc)") : t("Full screen")}>
      {full !== "off" ? "✕ Exit full screen" : "⛶ Full screen"}
    </button>
  );
  // In full screen the picture is as big as fits, at 16:9, leaving room for the board's toolbar.
  const fitWidth = full !== "off" ? { width: `min(100%, calc((100dvh - ${stage === "board" ? 11 : 3.5}rem) * 16 / 9))`, margin: "0 auto" } : undefined;

  if (state?.me.waiting) {
    return (
      <div className="card space-y-3" data-testid="waiting-room">
        <p className="font-medium">{t("You're in the waiting room.")}</p>
        <p className="text-sm text-stone-600">{t("The host will let you in shortly. Keep this page open; it moves you in by itself.")}</p>
        <button type="button" className="btn-secondary" onClick={() => { leave(); setJoined(false); }}>{t("Leave")}</button>
      </div>
    );
  }

  const inRoom = state?.me.room ?? null;
  const roomName = inRoom ? state?.lesson.breakouts?.[inRoom - 1] ?? `Room ${inRoom}` : null;
  // Other people's cameras (a staff meeting), shown as small tiles under the main picture.
  const tiles = remote.filter((r) => r.kind === "video" && r.track !== camTrack).map((r) => ({ r, who: state?.people.find((p) => p.tracks.some((tv) => tv.name === r.trackName))?.name ?? "" }));

  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_320px]" data-testid="lesson-room">
      {audioTracks.map((tv) => <AudioOut key={tv.id} track={tv} />)}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-stone-300 p-0.5 text-sm" role="tablist">
            {(["teacher", "board"] as const).map((x) => (
              <button key={x} type="button" role="tab" aria-selected={stage === x} onClick={() => { setStage(x); stagePicked.current = true; }}
                className={`rounded-md px-3 py-1 ${stage === x ? "bg-brand-600 text-white" : ""}`}>{x === "teacher" ? (screenTrack ? t("Screen") : t("Teacher")) : t("Whiteboard")}</button>
            ))}
          </div>
          {!host && (
            <select className="input w-auto py-1 text-sm" value={mode} onChange={(e) => changeMode(e.target.value as Mode)} aria-label={t("Data use")}>
              {MODES.map((m) => <option key={m.id} value={m.id}>{m.label} ({m.hint})</option>)}
            </select>
          )}
          {fullBtn}
          <span className="ml-auto text-xs text-stone-500">{others}{" "}{t("in the lesson")}{link && link.state !== "connected" && link.state !== "new" ? fill(t(" · video %s"), link.state === "connecting" ? "connecting…" : "reconnecting…") : ""}</span>
        </div>

        {roomName && <p className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800" data-testid="breakout-banner">{host ? fill(t("You're visiting %s."), roomName) : fill(t("You're in %s with %s. Everyone here can speak."), roomName, (state?.people ?? []).filter((p) => p.userId !== state?.me.userId).map((p) => p.name).join(", ") || "no one yet")}</p>}
        <div ref={stageBox} data-testid="lesson-stage" data-full={full}
          className={full === "off" ? "" : "flex flex-col gap-1 overflow-auto p-1"}
          style={full === "off" ? undefined : { background: "#0c0a09", ...(full === "fill" ? { position: "fixed", inset: 0, zIndex: 60 } : {}) }}>
        {full !== "off" && (
          <div className="flex items-center gap-2 px-1 text-sm" style={{ color: "#e7e5e4" }}>
            <div className="inline-flex rounded-lg p-0.5" style={{ border: "1px solid #57534e" }} role="tablist">
              {(["teacher", "board"] as const).map((x) => (
                <button key={x} type="button" role="tab" aria-selected={stage === x} onClick={() => { setStage(x); stagePicked.current = true; }}
                  className="rounded-md px-3 py-0.5" style={stage === x ? { background: "#15803d", color: "#fff" } : undefined}>{x === "teacher" ? (screenTrack ? t("Screen") : t("Teacher")) : t("Whiteboard")}</button>
              ))}
            </div>
            <span className="truncate">{others}{" "}{t("in the lesson")}</span>
            <button type="button" onClick={toggleFull} className="ml-auto rounded-md px-2 py-0.5" style={{ border: "1px solid #57534e" }} data-testid="lesson-fullscreen-exit">{t("✕ Exit full screen")}</button>
          </div>
        )}
        <div style={fitWidth} className="w-full">
        {stage === "board" ? (
          <Whiteboard items={board_.items} canDraw={host} canUndo={board_.canUndo} canRedo={board_.canRedo} onStep={boardStep}>
            {camTrack && (host || mode !== "audio") && <FloatingCam track={camTrack} mirror={host} />}
          </Whiteboard>
        ) : (
          <div className="relative overflow-hidden rounded-xl" style={{ aspectRatio: "16 / 9", background: "#1c1917" }}>
            {screenTrack ? <VideoOut track={screenTrack} contain />
              : camTrack && (host || mode !== "audio") ? <VideoOut track={camTrack} mirror={host} />
              : <div className="flex h-full items-center justify-center p-6 text-center text-sm" style={{ color: "#d6d3d1" }}>{roomName && !teacher ? `${roomName}: talk with your group. ${meeting ? "The host" : "The teacher"} may drop in.` : mode === "audio" && !host ? t("Sound only, to save data. Switch to video above to see the teacher.") : teacher ? fill(t("%s has no camera on."), teacher.name) : meeting ? t("Waiting for the host…") : t("Waiting for the teacher…")}</div>}
          </div>
        )}
        </div>
        </div>
        {(tiles.length > 0 || (!host && camOn && mine.video)) && (
          <div className="flex flex-wrap gap-2" data-testid="video-tiles">
            {!host && camOn && mine.video && <div className="w-40"><div className="overflow-hidden rounded-lg" style={{ aspectRatio: "16 / 9", background: "#1c1917" }}><VideoOut track={mine.video} mirror /></div><p className="truncate text-xs text-stone-500">{t("You")}</p></div>}
            {tiles.map(({ r, who }) => <div key={r.trackName} className="w-40"><div className="overflow-hidden rounded-lg" style={{ aspectRatio: "16 / 9", background: "#1c1917" }}><VideoOut track={r.track} /></div><p className="truncate text-xs text-stone-500">{who}</p></div>)}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {(host || state?.me.canSpeak) && link && (
            <button type="button" className={micOn ? "btn" : "btn-secondary"} onClick={toggleMic} aria-pressed={micOn}>{micOn ? "🎙 Microphone on" : "🎙 Microphone off"}</button>
          )}
          {(host || state?.me.canVideo) && link && <button type="button" className={camOn ? "btn" : "btn-secondary"} onClick={toggleCam} aria-pressed={camOn}>{camOn ? "📷 Camera on" : "📷 Camera off"}</button>}
          {host && link && canShare && <button type="button" className={sharing ? "btn" : "btn-secondary"} onClick={toggleShare} aria-pressed={sharing}>{sharing ? "🖥 Stop sharing" : "🖥 Share screen"}</button>}
          {!host && (
            <button type="button" className={state?.me.handUp ? "btn" : "btn-secondary"} aria-pressed={!!state?.me.handUp}
              onClick={toggleHand}>
              ✋ {state?.me.handUp ? t("Lower hand") : t("Raise hand")}</button>
          )}
          {!host && link && state?.me.canSpeak && !micOn && <span className="self-center text-sm text-green-700">{t("You may speak now: turn your microphone on.")}</span>}
          {canRecordHere && host && link && !meeting && recStep !== "asking" && canRecord() && (
            <button type="button" className={recStep === "on" ? "btn" : "btn-secondary"} disabled={recStep === "starting"} aria-pressed={recStep === "on"} data-testid="record-lesson"
              onClick={() => { if (recStep === "on") void recorder.current?.stop(); else setRecStep("asking"); }}>⏺ {recStep === "on" ? t("Stop recording") : t("Record")}</button>
          )}
          <button type="button" className="btn-secondary ml-auto" onClick={() => { leave(); setJoined(false); }}>{t("Leave")}</button>
        </div>
        {canRecordHere && host && recStep === "asking" && (
          <div className="card space-y-2 text-sm" data-testid="record-confirm">
            <p className="font-medium">{t("Record this lesson?")}</p>
            <p>{t("It keeps your camera, your shared screen, the whiteboard and your voice. Learners' cameras and microphones are not connected to it, and everyone is told while it runs.")}</p>
            <p>{t("Use headphones if learners will speak, or your microphone may pick them up from the speaker. Don't show marks, messages or class lists on your screen.")}</p>
            <p>{fill(t("The class can watch it here for %s days. Then it is deleted by itself."), keepDays)}</p>
            <div className="flex flex-wrap gap-2"><button type="button" className="btn" onClick={() => void startRecording()}>{t("Start recording")}</button>
              <button type="button" className="btn-secondary" onClick={() => setRecStep("off")}>{t("Not now")}</button></div>
          </div>
        )}
        {state?.lesson.recording && (
          <p className="flex items-center gap-2 text-sm text-red-700" role="status" data-testid="recording-notice"><span aria-hidden className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-red-600" />
            {state.lesson.breakouts ? t("Recording is waiting while the groups talk.") : t("This lesson is being recorded: only the teacher's camera, screen, whiteboard and voice.")}</p>
        )}
        {note && <p className="text-sm text-amber-700" role="status">{note}</p>}
        {link && <HealthBar h={health} host={host} micOn={micOn} camOn={camOn} sharing={sharing} board={boardBusy} mode={mode} people={state?.people ?? []} />}
      </div>

      <aside className="card flex max-h-[70vh] min-h-80 flex-col gap-2 p-3">
        <div className="flex gap-1 text-sm" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "chat"} onClick={() => setTab("chat")} className={`flex-1 rounded-md px-2 py-1 ${tab === "chat" ? "bg-stone-100 font-semibold" : ""}`}>{t("Chat")}</button>
          <button type="button" role="tab" aria-selected={tab === "people"} onClick={() => setTab("people")} className={`flex-1 rounded-md px-2 py-1 ${tab === "people" ? "bg-stone-100 font-semibold" : ""}`}>
            {t("People (")}{others}){hands.length ? ` · ✋${hands.length}` : ""}</button>
          {host && <button type="button" role="tab" aria-selected={tab === "rooms"} onClick={() => setTab("rooms")} className={`flex-1 rounded-md px-2 py-1 ${tab === "rooms" ? "bg-stone-100 font-semibold" : ""}`} data-testid="rooms-tab">
            {t("Rooms")}{state?.waiting.length ? fill(t(" · %s waiting"), state.waiting.length) : ""}</button>}
        </div>
        {tab === "chat"
          ? <Chat messages={messages} me={state?.me.userId ?? ""} host={host} chatOn={!!state?.lesson.chatOn} post={post} onError={setNote} onSent={refresh} />
          : tab === "rooms" && host ? <Rooms state={state} post={post} onError={setNote} onDone={refresh} />
          : <People state={state} hands={hands} host={host} post={post} onError={setNote} />}
      </aside>
    </div>
  );
}

/** The host's controls for the waiting room and breakout rooms. */
function Rooms({ state, post, onError, onDone }: { state: State | null; post: Post; onError(m: string): void; onDone(): Promise<unknown> }) {
  const t = useT();
  const [count, setCount] = useState(2);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (body: Record<string, unknown>) => {
    setBusy(true);
    try { await post(body); await onDone(); } catch (e) { onError(e instanceof Error ? e.message : "That didn't work."); } finally { setBusy(false); }
  };
  if (!state) return null;
  const names = state.lesson.breakouts;
  const others = state.people.filter((p) => p.role !== "host");
  return (
    <div className="flex-1 space-y-4 overflow-y-auto text-sm" data-testid="rooms-panel">
      <section className="space-y-2">
        <label className="flex items-center gap-2"><input type="checkbox" checked={state.lesson.waitingRoom} disabled={busy} onChange={(e) => run({ op: "settings", waitingRoom: e.target.checked })} />{" "}{t("Waiting room")}</label>
        {state.waiting.length > 0 && (
          <div className="space-y-1 rounded-md bg-amber-50 p-2">
            <div className="flex items-center justify-between"><span className="font-medium">{t("Waiting (")}{state.waiting.length})</span><button type="button" className="underline" disabled={busy} onClick={() => run({ op: "admit" })}>{t("Let everyone in")}</button></div>
            {state.waiting.map((w) => (
              <div key={w.userId} className="flex items-center gap-2"><span className="flex-1 truncate">{w.name}</span>
                <button type="button" className="btn-sm btn" disabled={busy} onClick={() => run({ op: "admit", userId: w.userId })}>{t("Let in")}</button>
                <button type="button" className="btn-sm btn-secondary" disabled={busy} onClick={() => run({ op: "deny", userId: w.userId })}>{t("Turn away")}</button></div>
            ))}
          </div>
        )}
        {state.lesson.waitingRoom && !state.waiting.length && <p className="text-xs text-stone-500">{t("No one is waiting.")}</p>}
      </section>
      <section className="space-y-2">
        <h3 className="font-semibold">{t("Breakout rooms")}</h3>
        {!names ? (
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs">{t("Rooms")}<input type="number" min={2} max={20} value={count} onChange={(e) => setCount(Number(e.target.value))} className="input w-20" /></label>
            <button type="button" className="btn" disabled={busy || others.length < 1} onClick={() => run({ op: "breakout-open", count })}>{t("Share everyone out")}</button>
            <p className="w-full text-xs text-stone-500">{others.length} {others.length === 1 ? "person" : "people"}{" "}{t("will be shared out at random. Everyone in a room can speak to their room.")}</p>
          </div>
        ) : (
          <div className="space-y-3">
            {[null, ...names.map((_, i) => i + 1)].map((room) => (
              <div key={room ?? 0} className="rounded-md border border-stone-200 p-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium">{room ? names[room - 1] : t("Main room")}</span>
                  {state.me.room === room ? <span className="text-xs text-brand-700">{t("You're here")}</span>
                    : <button type="button" className="underline" disabled={busy} onClick={() => run({ op: "breakout-visit", room })}>{t("Go here")}</button>}
                </div>
                {others.filter((p) => (p.room ?? null) === room).map((p) => (
                  <div key={p.userId} className="flex items-center gap-2"><span className="flex-1 truncate">{p.name}</span>
                    <select aria-label={fill(t("Move %s"), p.name)} className="input w-auto py-0 text-xs" value={p.room ?? 0} disabled={busy}
                      onChange={(e) => run({ op: "breakout-move", userId: p.userId, room: Number(e.target.value) || null })}>
                      <option value={0}>{t("Main room")}</option>{names.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
                    </select></div>
                ))}
              </div>
            ))}
            <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void run({ op: "broadcast", text }).then(() => setText("")); }}>
              <input className="input flex-1 py-1" placeholder={t("Message to every room")} value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
              <button className="btn-secondary btn-sm" disabled={busy}>{t("Send")}</button>
            </form>
            <button type="button" className="btn w-full" disabled={busy} onClick={() => run({ op: "breakout-close" })}>{t("Close all rooms and bring everyone back")}</button>
          </div>
        )}
      </section>
    </div>
  );
}

function VideoOut({ track, mirror, contain }: { track: MediaStreamTrack; mirror?: boolean; contain?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (ref.current) ref.current.srcObject = new MediaStream([track]); }, [track]);
  return <video ref={ref} autoPlay playsInline muted className={`h-full w-full ${contain ? "object-contain" : "object-cover"} ${mirror ? "-scale-x-100" : ""}`} />;
}

function AudioOut({ track }: { track: MediaStreamTrack }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => { if (ref.current) { ref.current.srcObject = new MediaStream([track]); void ref.current.play().catch(() => undefined); } }, [track]);
  return <audio ref={ref} autoPlay />;
}

function Chat({ messages, me, host, chatOn, post, onError, onSent }: { messages: Message[]; me: string; host: boolean; chatOn: boolean; post: Post; onError(m: string): void; onSent(): Promise<unknown> }) {
  const t = useT();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [messages.length]);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try { await post({ op: "chat", text }); setText(""); await onSent(); } catch (err) { onError(err instanceof Error ? err.message : "Not sent."); } finally { setBusy(false); }
  };
  const when = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });
  return (
    <>
      <div className="flex-1 space-y-2 overflow-y-auto text-sm" aria-live="polite">
        {messages.map((m) => (
          <div key={m.id} className={m.hidden ? "opacity-50" : ""}>
            <span className={`font-semibold ${m.userId === me ? "text-brand-700" : ""}`}>{m.name}</span> <span className="text-[10px] text-stone-500">{when(m.at)}</span>
            {host && !m.hidden && <button type="button" className="ml-1 text-[10px] text-stone-400 underline" onClick={() => void post({ op: "hide", messageId: m.id }).catch(() => undefined)}>hide</button>}
            <p className="whitespace-pre-wrap break-words">{m.hidden ? t("(hidden by the teacher)") : m.body}</p>
          </div>
        ))}
        {!messages.length && <p className="muted text-xs">{t("No messages yet.")}</p>}
        <div ref={end} />
      </div>
      {chatOn || host
        ? <form onSubmit={send} className="flex gap-2"><input className="input" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder={t("Write to the class")} aria-label={t("Message")} /><button className="btn" disabled={busy}>{t("Send")}</button></form>
        : <p className="text-xs text-stone-500">{t("The teacher has paused the chat.")}</p>}
    </>
  );
}

function People({ state, hands, host, post, onError }: { state: State | null; hands: Person[]; host: boolean; post: Post; onError(m: string): void }) {
  const t = useT();
  const act = (body: Record<string, unknown>) => void post(body).catch((e) => onError(e.message));
  const [removing, setRemoving] = useState<string | null>(null);
  const people = useMemo(() => [...(state?.people ?? [])].sort((a, b) => (a.role === "host" ? -1 : b.role === "host" ? 1 : 0) || (a.handUp ? 0 : 1) - (b.handUp ? 0 : 1) || a.name.localeCompare(b.name)), [state]);
  return (
    <div className="flex-1 space-y-2 overflow-y-auto text-sm">
      {host && state && (
        <div className="space-y-1 rounded-lg bg-stone-50 p-2 text-xs">
          <label className="flex items-center gap-2"><input type="checkbox" checked={state.lesson.chatOn} onChange={(e) => act({ op: "settings", chatOn: e.target.checked })} />{" "}{t("Students can chat")}</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={state.lesson.openMic} onChange={(e) => act({ op: "settings", openMic: e.target.checked })} />{" "}{t("Anyone can use their microphone")}</label>
          {hands.length > 0 && <button type="button" className="text-brand-700 underline" onClick={() => act({ op: "lower" })}>{t("Lower all hands")}</button>}
        </div>
      )}
      {people.map((p) => (
        <div key={p.userId} className="flex items-center gap-2">
          <span className="min-w-0 flex-1">
            <span className="block truncate">{p.handUp ? "✋ " : ""}{p.name}{p.role === "host" ? t(" (teacher)") : ""}{p.tracks.some((tv) => tv.kind === "audio") && p.role !== "host" ? " 🎙" : ""}</span>
            {host && p.role !== "host" && <Reach r={p.health} sharing={!!state?.people.some((x) => x.role === "host" && x.tracks.some((tv) => tv.kind === "screen"))} />}
          </span>
          {host && p.role !== "host" && (
            <>
              <button type="button" className="btn-secondary btn-sm" onClick={() => act({ op: "allow", userId: p.userId, on: !p.canSpeak })}>{p.canSpeak ? t("Mute") : t("Let speak")}</button>
              {p.handUp && <button type="button" className="btn-secondary btn-sm" onClick={() => act({ op: "lower", userId: p.userId })} aria-label={fill(t("Lower %s's hand"), p.name)}>↓</button>}
              {removing === p.userId
                ? <button type="button" className="btn btn-sm bg-red-600 hover:bg-red-700" onClick={() => { setRemoving(null); act({ op: "remove", userId: p.userId }); }}>{t("Remove?")}</button>
                : <button type="button" className="btn-secondary btn-sm" onClick={() => setRemoving(p.userId)} aria-label={fill(t("Remove %s"), p.name)}>✕</button>}
            </>
          )}
        </div>
      ))}
    </div>
  );
}

/** A small light: green and blinking while data flows, grey when off, red when it should flow but doesn't. */
function Light({ on, expected = true, label }: { on: boolean; expected?: boolean; label: string }) {
  const tone = on ? "bg-green-500 animate-pulse" : expected ? "bg-red-500" : "bg-stone-300";
  return <span className="inline-flex items-center gap-1 whitespace-nowrap"><span aria-hidden className={`inline-block h-2 w-2 rounded-full ${tone}`} />{label}<span className="sr-only">{on ? " working" : expected ? " not arriving" : " off"}</span></span>;
}

/** A sound level meter, 0 to 1. */
function Meter({ level, label }: { level: number | null; label: string }) {
  const pct = Math.min(100, Math.round(Math.sqrt(level ?? 0) * 100)); // square root: quiet speech still shows
  return (
    <span className="inline-flex items-center gap-1.5" title={label}>
      <span className="text-stone-500">{label}</span>
      <span className="relative inline-block h-2 w-20 overflow-hidden rounded bg-stone-200" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={label}>
        <span className={`absolute inset-y-0 left-0 ${pct > 85 ? "bg-red-500" : "bg-green-500"} transition-[width] duration-200`} style={{ width: `${pct}%` }} />
      </span>
    </span>
  );
}

function quality(rtt: number | null, loss: number) {
  if (rtt == null) return { text: "checking…", cls: "text-stone-500" };
  if (rtt < 250 && loss < 2) return { text: "good", cls: "text-green-700" };
  if (rtt < 600 && loss < 8) return { text: "fair", cls: "text-amber-700" };
  return { text: "weak", cls: "text-red-700" };
}
const mb = (x: number) => (x < 1 ? x.toFixed(2) : x < 10 ? x.toFixed(1) : Math.round(x).toString());

/** Live health of the lesson: what this device sends or receives, connection quality and data used. */
function HealthBar({ h, host, micOn, camOn, sharing, board, mode, people }: { h: LinkHealth | null; host: boolean; micOn: boolean; camOn: boolean; sharing: boolean; board: boolean; mode: Mode; people: Person[] }) {
  const t = useT();
  if (!h) return <p className="text-xs text-stone-500" data-testid="lesson-health">{t("Checking the connection…")}</p>;
  const q = quality(h.rttMs, h.inLossPct);
  const conn = <span>{t("Connection")}{" "}<b className={q.cls}>{q.text}</b>{h.rttMs != null ? ` · ${h.rttMs} ms` : ""}{h.inLossPct >= 1 ? fill(t(" · %s% lost"), h.inLossPct.toFixed(1)) : ""}</span>;
  const used = <span title={t("Since you joined this lesson")}>{t("Data")}{" "}<b>↑ {mb(h.sentMB)} MB</b>{" "}{t("sent ·")}{" "}<b>↓ {mb(h.gotMB)} MB</b>{" "}{t("received ·")}{" "}<b>{mb(h.usedMB)} MB</b>{" "}{t("in all")}</span>;
  if (host) {
    const students = people.filter((p) => p.role !== "host");
    const fresh = students.filter((p) => p.health);
    const count = (k: "sound" | "video" | "screen") => fresh.filter((p) => p.health![k]).length;
    return (
      <div className="space-y-1.5 rounded-lg border border-stone-200 bg-stone-50 p-2 text-xs" data-testid="lesson-health">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Meter level={micOn ? h.micLevel : 0} label={t("Your microphone")} />
          <Light on={micOn && flowing(h.sending.audio, 1)} expected={micOn} label={t("Sound going out")} />
          <Light on={camOn && flowing(h.sending.video)} expected={camOn} label={t("Camera")} />
          <Light on={sharing && flowing(h.sending.screen, 0.5)} expected={sharing} label={t("Screen")} />
          <Light on={board} expected={false} label={t("Whiteboard")} />
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-stone-700">
          {conn}
          <span>{t("Sending")}{" "}<b>{Math.round(h.outKbps)} kbps</b>{h.upKbps ? fill(t(" (room for about %s kbps)"), h.upKbps) : ""}</span>
          {used}
        </div>
        {students.length > 0 && (
          <div className="text-stone-700">
            {t("Students:")}{" "}<b>{count("sound")}</b> of {students.length}{" "}{t("hear you")}
            {camOn && <> · <b>{count("video")}</b>{" "}{t("see your camera")}</>}
            {sharing && <> · <b>{count("screen")}</b>{" "}{t("see your screen")}</>}
            {fresh.length < students.length && <span className="text-stone-500"> · {students.length - fresh.length}{" "}{t("still connecting")}</span>}
            <span className="text-stone-500">{" "}{t("(details under People)")}</span>
          </div>
        )}
      </div>
    );
  }
  const r = h.receiving;
  const teacherSends = (k: Kind) => people.some((p) => p.role === "host" && p.tracks.some((tv) => tv.kind === k));
  const seeing = mode !== "audio";
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-stone-200 bg-stone-50 p-2 text-xs" data-testid="lesson-health">
      <Meter level={r.audio?.level ?? 0} label={t("Teacher's voice")} />
      <Light on={flowing(r.audio, 1)} expected={teacherSends("audio")} label={t("Sound")} />
      <Light on={seeing && flowing(r.video)} expected={seeing && teacherSends("video")} label={seeing ? t("Video") : t("Video off (saving data)")} />
      {teacherSends("screen") && <Light on={seeing && flowing(r.screen, 0.5)} expected={seeing} label={t("Screen")} />}
      <Light on={board} expected={false} label={t("Whiteboard")} />
      {conn}
      {used}
    </div>
  );
}

/** For the teacher: what reaches one student. */
function Reach({ r, sharing }: { r: Reported | null; sharing: boolean }) {
  const t = useT();
  if (!r) return <span className="block text-[11px] text-stone-500">{t("Connecting…")}</span>;
  const q = quality(r.rtt, r.loss);
  const seeing = r.mode !== "audio";
  return (
    <span className="flex flex-wrap gap-x-2 text-[11px] text-stone-600">
      <Light on={r.sound} label="hears" />
      {seeing ? <Light on={r.video} label="sees" /> : <span className="text-stone-500">{t("sound only")}</span>}
      {sharing && seeing && <Light on={r.screen} label="screen" />}
      <span className={q.cls}>{q.text}</span>
      <span>{r.kbps} kbps{r.loss >= 1 ? `, ${r.loss}% lost` : ""}</span>
      <span>{mb(r.mb)} MB</span>
    </span>
  );
}

type Corner = "tl" | "tr" | "bl" | "br";
const CORNER: Record<Corner, React.CSSProperties> = { tl: { left: 8, top: 8 }, tr: { right: 8, top: 8 }, bl: { left: 8, bottom: 8 }, br: { right: 8, bottom: 8 } };

/**
 * The teacher's camera over the whiteboard: 28% of the board's width at 16:9, so about 8% of the board on every
 * screen (phone or desktop, any camera shape). Drag it to another corner, or hide it.
 */
function FloatingCam({ track, mirror }: { track: MediaStreamTrack; mirror?: boolean }) {
  const t = useT();
  const [corner, setCorner] = useState<Corner>("br");
  const [hidden, setHidden] = useState(false);
  const [drag, setDrag] = useState<{ dx: number; dy: number; x: number; y: number } | null>(null);
  const el = useRef<HTMLDivElement>(null);
  if (hidden) {
    return <button type="button" onClick={() => setHidden(false)} className="absolute bottom-2 right-2 rounded-full bg-stone-900/70 px-2.5 py-1 text-xs text-white" data-testid="board-cam-show">{t("📷 Show camera")}</button>;
  }
  const down = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    const r = el.current!.getBoundingClientRect(), pr = el.current!.parentElement!.getBoundingClientRect();
    el.current!.setPointerCapture(e.pointerId);
    setDrag({ dx: e.clientX - r.left, dy: e.clientY - r.top, x: r.left - pr.left, y: r.top - pr.top });
  };
  const move = (e: React.PointerEvent) => {
    if (!drag) return;
    const pr = el.current!.parentElement!.getBoundingClientRect();
    setDrag({ ...drag, x: e.clientX - pr.left - drag.dx, y: e.clientY - pr.top - drag.dy });
  };
  const up = () => {
    if (!drag) return;
    const pr = el.current!.parentElement!.getBoundingClientRect(), r = el.current!.getBoundingClientRect();
    const right = drag.x + r.width / 2 > pr.width / 2, bottom = drag.y + r.height / 2 > pr.height / 2;
    setCorner(`${bottom ? "b" : "t"}${right ? "r" : "l"}` as Corner);
    setDrag(null);
  };
  return (
    <div ref={el} data-testid="board-cam"
      className={`absolute z-10 w-[28%] touch-none overflow-hidden rounded-lg border-2 border-white shadow-lg ${drag ? "cursor-grabbing" : "cursor-grab"}`}
      style={{ aspectRatio: "16 / 9", ...(drag ? { left: drag.x, top: drag.y } : CORNER[corner]) }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className="h-full w-full" style={{ background: "#000" }}><VideoOut track={track} mirror={mirror} /></div>
      <button type="button" onClick={() => setHidden(true)} className="absolute right-1 top-1 rounded bg-black/60 px-1.5 text-xs leading-5 text-white" aria-label={t("Hide the camera")}>−</button>
    </div>
  );
}
