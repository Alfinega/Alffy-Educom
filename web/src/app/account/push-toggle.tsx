"use client";
import { useEffect, useState } from "react";
import { removePushSubscription, savePushSubscription } from "./presence-actions";

const b64ToBytes = (s: string) => { const p = "=".repeat((4 - (s.length % 4)) % 4); const raw = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };

/** Turns push notifications on or off for this browser (C-EDU-058). */
export function PushToggle({ publicKey }: { publicKey: string | null }) {
  const [state, setState] = useState<"checking" | "off" | "on" | "blocked" | "unsupported">("checking");
  const [msg, setMsg] = useState("");
  useEffect(() => {
    (async () => {
      if (!publicKey || !("serviceWorker" in navigator) || !("PushManager" in window) || typeof Notification === "undefined") { setState("unsupported"); return; }
      if (Notification.permission === "denied") { setState("blocked"); return; }
      const reg = await navigator.serviceWorker.getRegistration();
      setState((await reg?.pushManager.getSubscription()) ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, [publicKey]);

  async function turnOn() {
    setMsg("");
    try {
      if ((await Notification.requestPermission()) !== "granted") { setState("blocked"); return; }
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js", { scope: "/" }));
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey!) });
      const r = await savePushSubscription(sub.toJSON());
      if (!r.ok) { await sub.unsubscribe(); setMsg(r.error ?? "Couldn't turn it on."); return; }
      setState("on");
    } catch { setMsg("This browser didn't allow push notifications."); }
  }
  async function turnOff() {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) { await removePushSubscription(sub.endpoint); await sub.unsubscribe(); }
    setState("off");
  }

  if (state === "checking") return null;
  if (state === "unsupported") return <p className="text-sm text-stone-500">{publicKey ? "This browser can't receive push notifications. On an iPhone, add EDUCOM to your home screen first." : "Push notifications aren't switched on for EDUCOM yet."}</p>;
  if (state === "blocked") return <p className="text-sm text-stone-500">Notifications are blocked for EDUCOM in this browser&apos;s settings. Allow them there, then come back.</p>;
  return (
    <div className="space-y-1 text-sm">
      <p>{state === "on" ? "This device gets push notifications." : "Get your notices on this device even when EDUCOM isn't open."}</p>
      <button type="button" className="btn-secondary btn-sm" onClick={() => void (state === "on" ? turnOff() : turnOn())}>{state === "on" ? "Turn off on this device" : "Turn on for this device"}</button>
      {msg && <p className="text-xs text-red-700">{msg}</p>}
    </div>
  );
}
