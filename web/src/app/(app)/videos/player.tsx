"use client";
import { useEffect, useRef, useState } from "react";
import { watchAction } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";

/** Plays a video lesson and reports how far the viewer got (C-EDU-090).
    Files report through the video element; YouTube and Vimeo through their players' postMessage events, so no outside script is loaded. */
export function Player({ id, provider, src, initial, initialState }: { id: string; provider: string; src: string; initial: number; initialState: string }) {
  const t = useT();
  const [pct, setPct] = useState(initial), [state, setState] = useState(initialState);
  const sent = useRef(initial), frame = useRef<HTMLIFrameElement>(null);
  const report = (p: number, done = false) => {
    if (!done && p < sent.current + 10 && p < 90) return;
    sent.current = Math.max(sent.current, p);
    watchAction(id, p, done).then((r) => { if (r.progress != null) { setPct(r.progress); setState(r.state ?? state); } });
  };
  useEffect(() => {
    if (provider === "file") return;
    const origin = provider === "youtube" ? "https://www.youtube-nocookie.com" : "https://player.vimeo.com";
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== origin || e.source !== frame.current?.contentWindow) return;
      let d: unknown = e.data;
      if (typeof d === "string") { try { d = JSON.parse(d); } catch { return; } }
      const m = d as { event?: string; info?: { currentTime?: number; duration?: number; playerState?: number }; data?: { percent?: number } };
      if (provider === "youtube" && m.event === "infoDelivery" && m.info?.currentTime != null && m.info.duration) report((m.info.currentTime / m.info.duration) * 100, m.info.playerState === 0);
      if (provider === "vimeo" && m.event === "timeupdate" && m.data?.percent != null) report(m.data.percent * 100);
      if (provider === "vimeo" && m.event === "ended") report(100, true);
      if (provider === "vimeo" && m.event === "ready") for (const value of ["timeupdate", "ended"]) frame.current?.contentWindow?.postMessage(JSON.stringify({ method: "addEventListener", value }), origin);
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider]);
  const listen = () => { if (provider === "youtube") frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "https://www.youtube-nocookie.com"); };
  const url = provider === "youtube" ? `${src}&enablejsapi=1` : provider === "vimeo" ? `${src}&api=1` : src;
  return (
    <div className="space-y-2">
      <div className="aspect-video w-full overflow-hidden rounded-lg bg-black">
        {provider === "file"
          ? <video src={url} controls preload="metadata" className="h-full w-full" data-testid="video-file" onTimeUpdate={(e) => { const v = e.currentTarget; if (v.duration) report((v.currentTime / v.duration) * 100); }} onEnded={() => report(100, true)} />
          : <iframe ref={frame} src={url} title={t("Video lesson")} className="h-full w-full" data-testid="video-frame" allow="encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" onLoad={listen} />}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span data-testid="watch-state">{state === "watched" ? t("Watched") : state === "started" ? fill(t("Started · %s%"), pct) : t("Not started")}</span>
        {state !== "watched" && <button type="button" className="btn-secondary" onClick={() => report(100, true)}>{t("I've watched it")}</button>}
      </div>
    </div>
  );
}
