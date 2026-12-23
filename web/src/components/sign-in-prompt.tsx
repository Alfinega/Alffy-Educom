"use client";
import { useEffect, useState } from "react";
import { fill } from "@/lib/i18n-dict";
import { useT } from "@/lib/i18n-client";

type Started = { id: string; number: number; expiresAt: string; devices: number };
const api = "/api/auth/educom/prompt";

async function call<T>(path: string, method: "GET" | "POST") {
  const r = await fetch(`${api}/${path}`, { method, headers: method === "POST" ? { "content-type": "application/json" } : undefined, body: method === "POST" ? "{}" : undefined, credentials: "same-origin", cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { message?: string }).message || "Something went wrong. Try again.");
  return j as T;
}

/** Second step without a code: ask the person's other signed-in devices "Is it you?" and wait for the answer. */
export function SignInPrompt() {
  const t = useT();
  const [started, setStarted] = useState<Started | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "sending" | "waiting" | "finishing">("idle");

  async function start() {
    setError(null); setState("sending");
    try {
      setStarted(await call<Started>("start", "POST"));
      setState("waiting");
    } catch (e) {
      setError((e as Error).message); setState("idle");
    }
  }

  useEffect(() => {
    if (state !== "waiting") return;
    const tv = setInterval(async () => {
      try {
        const { status } = await call<{ status: string }>("status", "GET");
        if (status === "approved") {
          setState("finishing");
          await call("finish", "POST");
          // A full load, so the new session cookie is used everywhere.
          window.location.assign("/start"); // eslint-disable-line @next/next/no-location-assign-relative-destination
        } else if (status === "denied") {
          setState("idle"); setStarted(null);
          setError(t("The sign-in was refused on your other device (or the wrong number was tapped). If it was you, try again."));
        } else if (status === "expired" || status === "none") {
          setState("idle"); setStarted(null);
          setError(t("No answer in 2 minutes. Try again, or use a code."));
        }
      } catch (e) {
        setState("idle"); setStarted(null); setError((e as Error).message);
      }
    }, 2000);
    return () => clearInterval(tv);
  }, [state, t]);

  if (started && state !== "idle") {
    return (
      <div className="card space-y-3 text-center" aria-live="polite">
        <p className="text-sm">{t("Open EDUCOM on a phone or computer where you're already signed in")}{started.devices > 1 ? fill(t(" (%s devices)"), started.devices) : ""}{t(", and tap this number:")}</p>
        <p className="text-6xl font-bold tracking-wide text-brand-700" data-testid="prompt-number">{started.number}</p>
        <p className="muted text-xs">{state === "finishing" ? t("Approved. Signing you in…") : t("Waiting for your answer…")}</p>
        <button type="button" className="text-xs underline" onClick={() => { setState("idle"); setStarted(null); }}>{t("Use a code instead")}</button>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <button type="button" className="btn-secondary w-full" onClick={start} disabled={state === "sending"}>{state === "sending" ? t("Sending…") : t("Get a prompt on my other device")}</button>
      {error && <p className="rounded bg-red-50 p-2 text-sm text-red-800" role="alert">{error}</p>}
    </div>
  );
}
