import { useEffect, useRef } from "react";
import { API_URL } from "./config";
import { useStore } from "./store";
import { getWebSavedAt, SAVE_EVERY, setWebSavedAt } from "./web-saved";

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
  }
  await w.close().catch(() => {});
  return ok;
}

export function BackgroundSave() {
  const { online, signedIn, snap, webLink } = useStore();
  const busy = useRef(false);
  const tried = useRef(0);
  const wasSignedIn = useRef(signedIn);

  useEffect(() => {
    if (wasSignedIn.current && !signedIn) {
      setWebSavedAt(null);
      void runHidden(`${API_URL}/offline-forget.html`, "educom:forgot", 20_000);
    }
    wasSignedIn.current = signedIn;
  }, [signedIn]);

  useEffect(() => {
    if (!online || !signedIn || !snap || busy.current) return;
    const last = getWebSavedAt();
    if (last && Date.now() - last < SAVE_EVERY) return;
    if (Date.now() - tried.current < 10 * 60 * 1000) return; // a failed try waits a while
    tried.current = Date.now();
    busy.current = true;
    supported()
      .then((yes) => yes ? webLink("/offline?warm=1").then((url) => runHidden(url, "educom:warm-done", 8 * 60 * 1000)) : false)
      .then((ok) => { if (ok) setWebSavedAt(Date.now()); })
      .catch(() => {})
      .finally(() => { busy.current = false; });
  }, [online, signedIn, snap, webLink]);

  return null;
}
