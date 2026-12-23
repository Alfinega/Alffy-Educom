"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { qrFinish, qrStart, qrStatus } from "../actions";
import { useT } from "@/lib/i18n-client";

type Shown = { svg: string; number: number; expiresAt: string };

/** Shows a QR code and the number to pick on the phone, then signs this computer in once the phone approves. */
export function QrSignIn() {
  const t = useT();
  const [shown, setShown] = useState<Shown | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const busy = useRef(false);

  const fresh = useCallback(async () => {
    setNote(null);
    const r = await qrStart();
    if (r.ok) setShown(r); else { setShown(null); setNote(r.error); }
  }, []);

  useEffect(() => {
    let on = true;
    qrStart().then((r) => { if (!on) return; if (r.ok) setShown(r); else setNote(r.error); });
    return () => { on = false; };
  }, []);

  useEffect(() => {
    if (!shown) return;
    const timer = setInterval(async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        const st = await qrStatus();
        if (st === "approved") { clearInterval(timer); const r = await qrFinish(); if (r && !r.ok) setNote(r.error); }
        else if (st === "denied") { clearInterval(timer); setShown(null); setNote(t("The phone refused this code. Nobody was signed in.")); }
        else if (st === "expired" || st === "used" || st === "none") { clearInterval(timer); setShown(null); setNote(t("This code has expired.")); }
      } finally { busy.current = false; }
    }, 2000);
    return () => clearInterval(timer);
  }, [shown, t]);

  return (
    <div className="card space-y-4 text-center">
      {shown ? (
        <>
          <div className="mx-auto w-[220px] rounded-lg bg-white p-2" dangerouslySetInnerHTML={{ __html: shown.svg }} />
          <p className="text-sm">{t("Scan it with the camera on a phone where you are already signed in to EDUCOM.")}</p>
          <p className="text-sm">{t("Then tap this number on the phone:")}</p>
          <p className="text-4xl font-bold tracking-wider" aria-live="polite">{shown.number}</p>
          <p className="muted text-xs">{t("The code works once, for 2 minutes.")}</p>
        </>
      ) : <p className="text-sm">{note ?? t("Making a code…")}</p>}
      {!shown && note && <button type="button" className="btn" onClick={() => void fresh()}>{t("Show a new code")}</button>}
    </div>
  );
}
