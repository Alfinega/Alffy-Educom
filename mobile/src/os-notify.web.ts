/**
 * System notifications on the desktop app (Tauri's notification plugin) and in a browser (Notification API).
 */
type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
const tauri = () => (globalThis as { __TAURI__?: { core?: { invoke?: Invoke } } }).__TAURI__?.core?.invoke;

export const osNotifySupported = () => !!tauri() || typeof Notification !== "undefined";

export async function osNotifyPermission(): Promise<"granted" | "denied" | "default" | "unsupported"> {
  const invoke = tauri();
  if (invoke) {
    try { return (await invoke("plugin:notification|is_permission_granted")) ? "granted" : "default"; } catch { return "unsupported"; }
  }
  return typeof Notification === "undefined" ? "unsupported" : Notification.permission;
}

export async function osNotifyAsk(): Promise<boolean> {
  const invoke = tauri();
  if (invoke) {
    try { return (await invoke("plugin:notification|request_permission")) === "granted"; } catch { return false; }
  }
  if (typeof Notification === "undefined") return false;
  return (await Notification.requestPermission()) === "granted";
}

export async function osNotify(title: string, body?: string): Promise<void> {
  try {
    if ((await osNotifyPermission()) !== "granted") return;
    const invoke = tauri();
    if (invoke) { await invoke("plugin:notification|notify", { options: { title, body } }); return; }
    new Notification(title, { body });
  } catch { /* not allowed here */ }
}
