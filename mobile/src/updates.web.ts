import { useCallback, useEffect, useState } from "react";
import { APP_RUNTIME_VERSION } from "@educom/brain/app";
import { API_URL, BUILD_COMMIT } from "./config";

export type UpdateState = { status: "idle" | "checking" | "downloading" | "ready" | "none" | "error"; apply(): void; check(): void; current: string };

/*
 * Over-the-air updates on desktop. The app's index.html has a small loader (desktop/scripts/prepare-app.mjs):
 * it runs a downloaded update kept in local storage if there is one, otherwise the scripts built into the app.
 * This hook downloads a newer update from educom.alfinega.com/api/updates/web; it starts on the next restart.
 * If an update fails to start, the loader drops it and goes back to the built-in app.
 */
const KEY = "educom.ota";
type Running = { id: string; commit: string | null } | undefined;
const running = () => (globalThis as { __EDUCOM_UPDATE__?: Running }).__EDUCOM_UPDATE__;
const currentCommit = () => running()?.commit ?? BUILD_COMMIT;

export function useAppUpdate(online: boolean): UpdateState {
  const [status, setStatus] = useState<UpdateState["status"]>("idle");
  const check = useCallback(async () => {
    try {
      setStatus("checking");
      const m = (await (await fetch(`${API_URL}/api/updates/web?runtime=${APP_RUNTIME_VERSION}`, { cache: "no-store" })).json()) as { id: string | null; commit: string | null; scripts?: string[] };
      const stored = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "null") as { id: string; build?: string } | null;
      if (!m.id || !m.scripts?.length || m.commit === currentCommit() || m.id === running()?.id) { setStatus("none"); return; }
      if (stored?.id === m.id && stored.build === (globalThis as { __EDUCOM_BUILD__?: string }).__EDUCOM_BUILD__) { setStatus("ready"); return; }
      setStatus("downloading");
      const scripts = await Promise.all(m.scripts.map(async (u) => {
        const r = await fetch(u, { cache: "no-store" });
        if (!r.ok) throw new Error(`update file ${r.status}`);
        return r.text();
      }));
      globalThis.localStorage.setItem(KEY, JSON.stringify({ id: m.id, commit: m.commit, runtime: APP_RUNTIME_VERSION, build: (globalThis as { __EDUCOM_BUILD__?: string }).__EDUCOM_BUILD__, scripts }));
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, []);
  useEffect(() => {
    if (!online) return;
    check();
    const t = setInterval(check, 30 * 60_000);
    return () => clearInterval(t);
  }, [online, check]);
  return { status, check, apply: () => globalThis.location?.reload(), current: running() ? `update ${running()!.id.slice(0, 8)}` : "built-in" };
}

/** The loader keeps an update only after it has started once without crashing. */
export function markBooted() {
  try { globalThis.localStorage?.removeItem("educom.ota.booting"); } catch { /* storage unavailable */ }
}
