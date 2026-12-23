"use client";
import { useEffect, useRef, useState } from "react";
import { askWorker, saveEverything, useOffline } from "@/components/offline-kit";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";

type Queued = { title: string; page: string; at: number };
type Problem = { title: string; at: number; message: string };
const when = (t: number) => new Date(t).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** What's saved on this device, what's waiting to be sent, and a button to save everything now. */
export function OfflineStatus({ auto }: { auto: boolean }) {
  const t = useT();
  const s = useOffline();
  const [queued, setQueued] = useState<Queued[]>([]);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const started = useRef(false);

  const refresh = async () => {
    const st = await askWorker<{ queued: Queued[]; problems: Problem[]; pages: number }>({ type: "status" }).catch(() => null);
    if (st) { setQueued(st.queued); setProblems(st.problems); }
  };

  async function save() {
    setMsg(null);
    try {
      const r = await saveEverything();
      setMsg(r.saved === 1 ? t("Saved 1 page on this device.") : fill(t("Saved %s pages on this device."), r.saved));
    } catch {
      setMsg(t("Couldn't save right now. Try again when you're online."));
    }
    await refresh();
  }

  // Tell the EDUCOM app how far saving has got (it shows the progress on its own screen).
  useEffect(() => {
    if (!auto || !s.warming) return;
    const m = `educom:warm-progress:${s.warming.saved}:${s.warming.total}`;
    document.title = m;
    (window as { ReactNativeWebView?: { postMessage(m: string): void } }).ReactNativeWebView?.postMessage(m);
  }, [auto, s.warming]);

  useEffect(() => {
    if (!s.ready) return;
    const t = setTimeout(() => {
    refresh();
    if (auto && !started.current) {
      started.current = true;
      // The EDUCOM app opens this page in the background to keep everything saved; tell it when it's done.
      save().finally(() => {
        document.title = "educom:warm-done";
        (window as { ReactNativeWebView?: { postMessage(m: string): void } }).ReactNativeWebView?.postMessage("educom:warm-done");
      });
    }
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.ready, s.queued]);

  if (!s.ready) return <div className="card"><p className="muted">{t("Getting offline support ready… If this doesn't change, this browser can't keep pages offline.")}</p></div>;

  return (
    <>
      <div className="card space-y-3">
        <h2 className="h2">{t("Saved on this device")}</h2>
        <p>{s.pagesSaved} page{s.pagesSaved === 1 ? "" : "s"} saved{s.lastWarm ? `, last updated ${when(s.lastWarm)}` : ""}{t(". They update by themselves every 30 minutes while you're online, and each time you open a page.")}</p>
        {s.warming && <p className="muted" data-testid="warming">{t("Saving…")}{" "}{s.warming.saved} of {s.warming.total} pages</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn" onClick={save} disabled={!!s.warming || !s.online}>{s.online ? t("Save everything now") : t("Needs internet")}</button>
          {msg && <span className="text-sm text-stone-600" role="status">{msg}</span>}
        </div>
      </div>
      <div className="card space-y-3">
        <h2 className="h2">{t("Waiting to send")}</h2>
        {queued.length === 0 ? <p className="muted">{t("Nothing waiting. Everything you changed has reached EDUCOM.")}</p> : (
          <ul className="divide-y divide-stone-200">
            {queued.map((q, i) => <li key={i} className="flex justify-between gap-3 py-2"><span>{q.title}</span><span className="muted text-sm">{when(q.at)}</span></li>)}
          </ul>
        )}
      </div>
      {problems.length > 0 && (
        <div className="card space-y-3">
          <h2 className="h2">{t("Couldn't be sent")}</h2>
          <ul className="divide-y divide-stone-200">
            {problems.map((p, i) => <li key={i} className="py-2"><div className="flex justify-between gap-3"><b>{p.title}</b><span className="muted text-sm">{when(p.at)}</span></div><p className="text-sm text-red-700">{p.message}</p></li>)}
          </ul>
          <button type="button" className="btn-secondary btn-sm" onClick={async () => { await askWorker({ type: "clear-problems" }); setProblems([]); }}>{t("Clear this list")}</button>
        </div>
      )}
    </>
  );
}
