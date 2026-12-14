import { useEffect, useRef } from "react";
import { API_URL } from "./config";
import { useStore } from "./store";
import { getWebSaved, SAVE_EVERY, setSaveFailed, setSaveProgress, setWebSavedAt, useWebSaved } from "./web-saved";

type Win = { title(): Promise<string>; close(): Promise<void>; once(e: string, cb: () => void): void };
type Tauri = {
  app?: { getVersion(): Promise<string> };
  webviewWindow?: { WebviewWindow?: new (label: string, o: { url: string; title: string; visible: boolean; width: number; height: number }) => Win };
};

const newer = (v: string, min: number[]) => {
  const p = v.split(".").map(Number);
  for (let i = 0; i < min.length; i++) if ((p[i] ?? 0) !== min[i]) return (p[i] ?? 0) > min[i];
  return true;
};

/**
 * Desktop: keeps every website page this person can open saved for offline use, in a hidden EDUCOM window that
 * opens the website's Offline page and closes once it says it's done. Needs the 0.3.0 desktop app or newer, which
 * can close that window (older ones save pages whenever a website window is open instead).
 */
let support: Promise<boolean> | null = null;
function supported(): Promise<boolean> {
  const T = (globalThis as { __TAURI__?: Tauri }).__TAURI__;
  if (!T?.webviewWindow?.WebviewWindow || !T.app) return Promise.resolve(false);
  return (support ??= T.app.getVersion().then((v) => newer(v, [0, 3, 0]), () => false));
}

async function runHidden(url: string, done: string, maxMs: number): Promise<boolean> {
  if (!(await supported())) return false;
  const W = (globalThis as { __TAURI__?: Tauri }).__TAURI__!.webviewWindow!.WebviewWindow!;
  const w = new W(`educom-bg-${Date.now()}`, { url, title: "EDUCOM", visible: false, width: 900, height: 700 });
  const start = Date.now();
  let ok = false;
  while (Date.now() - start < maxMs) {
    await new Promise((r) => setTimeout(r, 3000));
    const t = await w.title().catch(() => "");
    if (t === done) { ok = true; break; }
    const p = /^educom:warm-progress:(\d+):(\d+)$/.exec(t);
    if (p) setSaveProgress({ saved: Number(p[1]), total: Number(p[2]) });
  }
  await w.close().catch(() => {});
  return ok;
}

export function BackgroundSave() {
  const { online, signedIn, snap, webLink } = useStore();
  const { requested } = useWebSaved();
  const busy = useRef(false);
  const lastTry = useRef(0);
  const lastRequest = useRef(0);
  const wasSignedIn = useRef(signedIn);

  useEffect(() => {
    if (wasSignedIn.current && !signedIn) {
      setWebSavedAt(null);
      void runHidden(`${API_URL}/offline-forget.html`, "educom:forgot", 20_000);
    }
    wasSignedIn.current = signedIn;
  }, [signedIn]);

  const ready = online && signedIn && !!snap;
  useEffect(() => {
    if (!ready || busy.current) return;
    const { savedAt } = getWebSaved();
    const asked = requested > lastRequest.current;
    const due = !savedAt || Date.now() - savedAt > SAVE_EVERY;
    if (!asked && (!due || Date.now() - lastTry.current < 5 * 60 * 1000)) return; // a failed try waits a little
    lastRequest.current = requested;
    lastTry.current = Date.now();
    busy.current = true;
    supported()
      .then(async (yes) => {
        if (!yes) return null; // desktop apps before 0.3.0 save screens whenever one is open instead
        setSaveProgress({ saved: 0, total: 0 });
        return runHidden(await webLink("/offline?warm=1"), "educom:warm-done", 10 * 60 * 1000);
      })
      .then((ok) => { if (ok) setWebSavedAt(Date.now()); else if (ok === false) setSaveFailed(); })
      .catch(() => setSaveFailed())
      .finally(() => { busy.current = false; });
  }, [ready, requested, webLink]);

  return null;
}
