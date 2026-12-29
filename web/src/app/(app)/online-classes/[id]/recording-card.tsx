"use client";
import { useRef } from "react";
import { ActionForm, Submit } from "@/components/action-form";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";
import { removeRecording } from "../actions";

type Item = { id: string; by: string; when: string; until: string; minutes: number; status: "recording" | "ready" | "deleted" };

/** A lesson's recordings, under the ended lesson (C-EDU-125). Only drawn when there are some and recording is switched on. */
export function RecordingCard({ items, host }: { items: Item[]; host: boolean }) {
  const t = useT();
  return (
    <section className="card space-y-4" data-testid="recordings">
      <h2 className="font-semibold">{t("Recording of this lesson")}</h2>
      {items.map((r) => (
        <div key={r.id} className="space-y-2">
          <p className="text-sm">{r.when} · {r.by} · {fill(t("%s min"), r.minutes)}</p>
          {r.status === "ready" && <Player id={r.id} />}
          {r.status === "recording" && <p className="muted text-sm">{t("Still being recorded.")}</p>}
          {r.status === "deleted" ? <p className="muted text-sm">{t("This recording has been deleted.")}</p>
            : <p className="text-xs text-stone-500">{fill(t("It is deleted by itself on %s."), r.until)}</p>}
          {host && r.status === "ready" && (
            <details><summary className="cursor-pointer text-sm underline">{t("Delete it now")}</summary>
              <ActionForm action={removeRecording} className="mt-2 flex flex-wrap items-center gap-2">
                <input type="hidden" name="id" value={r.id} />
                <p className="text-sm">{t("The class can no longer watch it, and it can't be brought back.")}</p>
                <Submit className="btn-secondary btn-sm text-red-700">{t("Delete the recording")}</Submit>
              </ActionForm>
            </details>
          )}
        </div>
      ))}
    </section>
  );
}

function Player({ id }: { id: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  // A recording made piece by piece doesn't say how long it is: jumping to the far end makes the browser work it out.
  const measure = () => {
    const v = ref.current;
    if (!v || Number.isFinite(v.duration)) return;
    const back = () => { v.removeEventListener("durationchange", back); v.currentTime = 0; };
    v.addEventListener("durationchange", back);
    v.currentTime = 1e7;
  };
  return <video ref={ref} controls playsInline preload="metadata" controlsList="nodownload" onLoadedMetadata={measure} src={`/api/recordings/${id}`}
    className="w-full rounded-lg" style={{ aspectRatio: "16 / 9", background: "#1c1917" }} data-testid="recording-player" />;
}
