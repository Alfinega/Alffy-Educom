import { useCallback, useEffect, useState } from "react";
import * as Updates from "expo-updates";

export type UpdateState = { status: "idle" | "checking" | "downloading" | "ready" | "none" | "error"; apply(): void; check(): void; current: string };

/**
 * Over-the-air updates on Android: expo-updates asks educom.alfinega.com/api/updates/manifest on each launch,
 * and this hook also checks while the app is open. A downloaded update starts on the next restart, or now if
 * the person taps "Restart".
 */
export function useAppUpdate(online: boolean): UpdateState {
  const [status, setStatus] = useState<UpdateState["status"]>("idle");
  const check = useCallback(async () => {
    if (!Updates.isEnabled || __DEV__) { setStatus("none"); return; }
    try {
      setStatus("checking");
      const r = await Updates.checkForUpdateAsync();
      if (!r.isAvailable) { setStatus("none"); return; }
      setStatus("downloading");
      const f = await Updates.fetchUpdateAsync();
      setStatus(f.isNew ? "ready" : "none");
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
  return { status, check, apply: () => { Updates.reloadAsync().catch(() => {}); }, current: Updates.updateId ? `update ${Updates.updateId.slice(0, 8)}` : "built-in" };
}

/** Called once the app has drawn its first screen (the desktop loader uses this to keep an update). */
export function markBooted() {}
