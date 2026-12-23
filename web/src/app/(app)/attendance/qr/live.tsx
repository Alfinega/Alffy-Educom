"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { closeQr, qrFrame, type Frame } from "./actions";
import { fill } from "@/lib/i18n-dict";
import { useLoc, useT } from "@/lib/i18n-client";

const LABEL: Record<string, string> = { present: "Present", late: "Late", outside: "Too far away (not marked)" };
const time = (iso: string, loc = "en-GB") => new Date(iso).toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });

export function LiveRegister({ id, className, initial }: { id: string; className: string; initial: Frame }) {
  const t = useT();
  const loc = useLoc();
  const router = useRouter();
  const [frame, setFrame] = useState<Frame>(initial);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [big, setBig] = useState(false);

  const load = useCallback(async () => {
    const r = await qrFrame(id);
    if (r.ok) { setFrame(r.frame); setError(null); } else setError(r.error);
  }, [id]);

  useEffect(() => {
    if (!frame.open) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [frame.open, load]);

  async function close(rest: boolean) {
    if (rest && !confirm("Mark everyone who hasn't checked in, and isn't already marked today, as absent? Parents may get an absence message.")) return;
    setBusy(true);
    const r = await closeQr(id, rest);
    setBusy(false);
    if (r?.error) setError(r.error); else { setNote(r?.ok ?? t("Register closed.")); await load(); router.refresh(); }
  }

  const counted = frame.checkins.filter((c) => c.status !== "outside");
  const outside = frame.checkins.filter((c) => c.status === "outside");
  return (
    <div className="grid gap-4 lg:grid-cols-[auto_1fr]">
      <div className={`card flex flex-col items-center gap-3 ${big ? "fixed inset-0 z-50 justify-center rounded-none" : ""}`}>
        <h2 className="text-lg font-semibold">{className}</h2>
        {frame.open && frame.svg ? (<>
          {/* The code is made on the server and holds only a link; it changes every 20 seconds. */}
          <div className={`rounded-lg bg-white p-2 ${big ? "w-[min(80vh,90vw)]" : "w-72"}`} aria-label={t("QR code for students to scan")} role="img" dangerouslySetInnerHTML={{ __html: frame.svg.replace(/width="\d+" height="\d+"/, 'width="100%" height="100%"') }} />
          <p className="text-center text-sm text-stone-600">{t("Students scan this with their phone camera, signed in to EDUCOM.")}<br />{t("It changes every 20 seconds, so a photo of it stops working.")}</p>
          <p className="text-sm">{t("Open until")}{" "}{time(frame.closesAt)}{" "}{t("· late after")}{" "}{time(frame.lateAfter)}{frame.locationCheck ? fill(t(" · within %s m"), frame.radiusM) : ""}</p>
          <button type="button" className="btn-secondary" onClick={() => setBig(!big)}>{big ? t("Back to the list") : t("Full screen for the projector")}</button>
        </>) : <p className="muted">{t("This register is closed.")}</p>}
      </div>
      <div className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">{counted.length} of {frame.total}{" "}{t("checked in")}</h2>
          {frame.open && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-secondary" disabled={busy} onClick={() => close(false)}>{t("Close")}</button>
              <button type="button" className="btn" disabled={busy} onClick={() => close(true)}>{t("Close and mark the rest absent")}</button>
            </div>
          )}
        </div>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {note && <p role="status" className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-700">{note}</p>}
        <ul className="divide-y divide-stone-200 text-sm dark:divide-stone-800">
          {counted.map((c) => <li key={c.name} className="flex justify-between py-1"><span>{c.name}</span><span className="text-stone-500">{t(LABEL[c.status])} · {time(c.at, loc)}{c.distanceM !== null ? ` · ${c.distanceM} m` : ""}</span></li>)}
        </ul>
        {counted.length === 0 && <p className="muted">{t("No one yet.")}</p>}
        {outside.length > 0 && (
          <div className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">
            <p className="font-medium">{t("Tried from too far away")}</p>
            <ul>{outside.map((c) => <li key={c.name}>{c.name}{t(": about")}{" "}{c.distanceM}{" "}{t("m away at")}{" "}{time(c.at)}</li>)}</ul>
            <p className="mt-1 text-xs">{t("They aren't marked. If they are in the room, their phone may be placing them badly: mark them on the register screen.")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
