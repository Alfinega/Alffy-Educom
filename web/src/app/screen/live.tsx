"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useLoc, useT } from "@/lib/i18n-client";

/** Asks for fresh figures every 20 seconds, keeps the display awake, and blanks itself at the end date even with no network. */
export function Live({ endsAt }: { endsAt: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 20_000);
    const left = endsAt - Date.now();
    const end = left < 2_000_000_000 ? setTimeout(() => { document.body.replaceChildren(); location.reload(); }, Math.max(0, left) + 500) : undefined;
    let lock: { release(): Promise<void> } | null = null;
    const wake = () => { if (document.visibilityState === "visible") (navigator as { wakeLock?: { request(k: "screen"): Promise<{ release(): Promise<void> }> } }).wakeLock?.request("screen").then((l) => { lock = l; }, () => {}); };
    wake(); document.addEventListener("visibilitychange", wake);
    return () => { clearInterval(t); clearTimeout(end); document.removeEventListener("visibilitychange", wake); lock?.release().catch(() => {}); };
  }, [router, endsAt]);
  return null;
}

export function Clock({ at }: { at: number }) {
  const loc = useLoc();
  const [now, setNow] = useState(at);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(t); }, []);
  const f = (o: Intl.DateTimeFormatOptions) => new Date(now).toLocaleString(loc, { ...o, timeZone: "Africa/Kampala" });
  return <div className="text-end"><div className="text-3xl font-semibold tabular-nums lg:text-5xl" suppressHydrationWarning>{f({ hour: "2-digit", minute: "2-digit" })}</div><div className="text-stone-500 lg:text-lg" suppressHydrationWarning>{f({ weekday: "long", day: "numeric", month: "long" })}</div></div>;
}

export function FullScreen() {
  const t = useT();
  return <button type="button" className="underline" onClick={() => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); }}>{t("Full screen")}</button>;
}
