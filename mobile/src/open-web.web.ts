type TauriWindow = new (label: string, opts: { url: string; title: string; width: number; height: number }) => { once(e: string, cb: () => void): void };

/** On desktop, website pages open in their own EDUCOM window (signed in through a one-time link). */
export function openWebWindow(url: string, title: string): boolean {
  const W = (globalThis as { __TAURI__?: { webviewWindow?: { WebviewWindow?: TauriWindow } } }).__TAURI__?.webviewWindow?.WebviewWindow;
  if (W) {
    new W(`web-${Date.now()}`, { url, title: `${title} · EDUCOM`, width: 1200, height: 820 });
    return true;
  }
  globalThis.open?.(url, "_blank", "noopener");
  return true;
}
