/**
 * Desktop (0.3.4+): EDUCOM pages show inside the main window, beside the menu, in one reused native
 * webview (desktop/src-tauri/src/lib.rs show_page). Older installers don't have it; showPage then
 * returns false and the app opens the page in its own window as before.
 */
export type Rect = { x: number; y: number; width: number; height: number };
type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
const invoke = () => (globalThis as { __TAURI__?: { core?: { invoke?: Invoke } } }).__TAURI__?.core?.invoke;

let missing = false;
export const pageViewAvailable = () => !!invoke() && !missing;

export async function showPage(url: string, r: Rect): Promise<boolean> {
  const call = invoke();
  if (!call || missing) return false;
  try {
    await call("show_page", { url, ...r });
    return true;
  } catch (e) {
    // An older installer without the command: fall back to windows.
    if (String(e).includes("not found") || String(e).includes("not allowed")) missing = true;
    return false;
  }
}

export async function placePage(r: Rect): Promise<void> {
  try { await invoke()?.("place_page", { ...r }); } catch { /* older installer */ }
}

export async function hidePage(): Promise<void> {
  try { await invoke()?.("hide_page"); } catch { /* older installer */ }
}
