"use client";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n-client";

/** Client-side buttons for error screens. */

export function RetryButton({ retry, label = "Try again" }: { retry?: () => void; label?: string }) {
  return <button type="button" className="btn" onClick={() => (retry ? retry() : location.reload())}>{label}</button>;
}

export function BackButton({ fallback = "/start" }: { fallback?: string }) {
  const t = useT();
  return (
    <button type="button" className="btn-secondary" onClick={() => (history.length > 1 ? history.back() : location.assign(fallback))}>{t("Go back")}</button>
  );
}

type Report = { kind: "boundary" | "report" | "not_found"; digest?: string; message?: string; note?: string };

/** Sends a short, safe error report to /api/errors. Fire and forget. */
export function sendErrorReport(r: Report) {
  try {
    const body = JSON.stringify({ ...r, path: location.pathname, at: new Date().toISOString() });
    if (navigator.sendBeacon?.(new URL("/api/errors", location.href), new Blob([body], { type: "application/json" }))) return Promise.resolve(true);
    return fetch("/api/errors", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).then((x) => x.ok, () => false);
  } catch {
    return Promise.resolve(false);
  }
}

/**
 * Logs a caught error once. Server errors arrive with only a digest (Next hides their message in production);
 * errors thrown in the browser have no digest, so their message (cut short) is logged instead.
 */
export function useLogError(error: unknown) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const e = error instanceof Error ? (error as Error & { digest?: string }) : null;
    sendErrorReport({ kind: "boundary", digest: e?.digest, message: e?.digest ? undefined : (e?.message ?? String(error)).slice(0, 300) });
  }, [error]);
}

/** "Report this problem": lets the person add a line about what they were doing. */
export function ReportProblem({ digest }: { digest?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const [note, setNote] = useState("");
  if (state === "sent") return <p className="w-full text-sm text-green-700" role="status">{t("Thank you. Your report was sent")}{digest ? ` with reference ${digest}` : ""}.</p>;
  if (!open) return <button type="button" className="btn-secondary" onClick={() => setOpen(true)}>{t("Report this problem")}</button>;
  return (
    <form className="w-full space-y-2 text-left" onSubmit={async (e) => {
      e.preventDefault();
      setState("sending");
      setState((await sendErrorReport({ kind: "report", digest, note: note.slice(0, 500) })) ? "sent" : "failed");
    }}>
      <label className="label" htmlFor="report-note">{t("What were you doing? (optional)")}</label>
      <textarea id="report-note" className="input" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("For example: saving marks for S2 Maths")} />
      <p className="text-xs text-stone-500">{t("Don't include passwords, codes or a student's private details.")}</p>
      <div className="flex gap-2">
        <button className="btn" disabled={state === "sending"}>{state === "sending" ? t("Sending…") : t("Send report")}</button>
        <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>{t("Cancel")}</button>
      </div>
      {state === "failed" && <p className="err" role="alert">{t("We couldn't send it. If you're offline, try again when you're back online.")}</p>}
    </form>
  );
}
