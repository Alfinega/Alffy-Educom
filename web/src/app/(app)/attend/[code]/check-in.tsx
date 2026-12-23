"use client";
import { useState } from "react";
import type { FormState } from "@/components/action-form";
import { checkInNow } from "./actions";
import { useT } from "@/lib/i18n-client";

export function CheckIn({ code, needsLocation }: { code: string; needsLocation: boolean }) {
  const t = useT();
  const [state, setState] = useState<FormState>(null);
  const [busy, setBusy] = useState(false);

  async function go() {
    setBusy(true);
    setState(null);
    let fix: { lat: number; lng: number; accuracy: number } | null = null;
    if (needsLocation) {
      fix = await new Promise((resolve) => {
        if (!("geolocation" in navigator)) return resolve(null);
        navigator.geolocation.getCurrentPosition(
          (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
          () => resolve(null),
          { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
        );
      });
    }
    setState(await checkInNow(code, fix));
    setBusy(false);
  }

  if (state?.ok) return <p role="status" className="rounded-lg bg-brand-50 px-4 py-3 text-lg font-medium text-brand-800">{state.ok}</p>;
  return (
    <div className="space-y-3">
      <button type="button" className="btn w-full py-3 text-lg" onClick={go} disabled={busy}>{busy ? (needsLocation ? t("Checking where you are…") : t("Checking in…")) : t("Check in")}</button>
      {needsLocation && <p className="text-sm text-stone-600">{t("Your teacher turned on the location check. Your phone will ask to share your location once; EDUCOM only keeps how far you were from the teacher.")}</p>}
      {state?.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
    </div>
  );
}
