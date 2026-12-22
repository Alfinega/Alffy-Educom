"use client";
import { useState } from "react";
import { ActionForm, Submit } from "@/components/action-form";
import { startQr } from "./actions";

export function StartQr({ streams, defaultStream }: { streams: { id: string; label: string }[]; defaultStream: string }) {
  const [check, setCheck] = useState(false);
  const [pos, setPos] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [locError, setLocError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  function locate() {
    setLocError(null);
    if (!("geolocation" in navigator)) { setLocError("This device can't share its location."); return; }
    setAsking(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setAsking(false); setPos({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }); },
      (e) => { setAsking(false); setPos(null); setLocError(e.code === 1 ? "Location is blocked for EDUCOM in this browser. Allow it, or turn the check off." : "Your device couldn't find its location. Try again."); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }

  return (
    <ActionForm action={startQr} className="card space-y-4">
      <>
        <h2 className="font-semibold">Start a QR register</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><label className="label" htmlFor="qr-stream">Class</label>
            <select id="qr-stream" name="streamId" defaultValue={defaultStream} className="input">{streams.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></div>
          <div><label className="label" htmlFor="qr-min">Open for (minutes)</label><input id="qr-min" name="minutes" type="number" min={5} max={120} defaultValue={15} className="input" /></div>
          <div><label className="label" htmlFor="qr-late">Late after (minutes)</label><input id="qr-late" name="lateAfter" type="number" min={0} max={120} defaultValue={10} className="input" /></div>
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="locationCheck" checked={check} onChange={(e) => { setCheck(e.target.checked); if (e.target.checked && !pos) locate(); }} className="mt-1" />
          <span>Check where students are. Only scans within the distance below of where you are now count, so a code shared outside the room doesn&apos;t work.</span>
        </label>
        {check && (
          <div className="grid gap-3 rounded-md bg-stone-50 p-3 text-sm sm:grid-cols-2 dark:bg-stone-900">
            <div><label className="label" htmlFor="qr-radius">Distance (metres)</label><input id="qr-radius" name="radiusM" type="number" min={30} max={2000} defaultValue={150} className="input" /></div>
            <div className="self-end">
              {pos ? <p>Your location is set (within about {pos.accuracy} m). <button type="button" className="underline" onClick={locate}>Find it again</button></p>
                : <button type="button" className="btn-secondary" onClick={locate} disabled={asking}>{asking ? "Finding your location…" : "Use my location"}</button>}
              {locError && <p className="text-red-700">{locError}</p>}
            </div>
            <input type="hidden" name="lat" value={pos?.lat ?? ""} />
            <input type="hidden" name="lng" value={pos?.lng ?? ""} />
          </div>
        )}
        <Submit>Show the code</Submit>
      </>
    </ActionForm>
  );
}
