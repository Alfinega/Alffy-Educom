"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { askAction } from "./actions";
import { useT } from "@/lib/i18n-client";

const TASKS = { improve: "Improve it", simplify: "Make it simpler", proofread: "Check spelling and grammar", summarise: "Summarise it", formal: "Make it more formal" };
/** The box where people ask the AI (C-EDU-091). A new conversation picks its mode; an existing one keeps it. */
export function AskBox({ conversationId, mode: fixed }: { conversationId?: string; mode?: string }) {
  const t = useT();
  const [mode, setMode] = useState(fixed ?? "assistant"), [task, setTask] = useState("improve"), [text, setText] = useState("");
  const [error, setError] = useState(""), [pending, start] = useTransition();
  const router = useRouter();
  const send = () => start(async () => {
    setError("");
    const r = await askAction({ conversationId: conversationId ?? null, mode, text, task: mode === "writing" ? task : null });
    if (r.error) return setError(r.error);
    setText("");
    if (!conversationId && r.conversationId) router.push(`/ai/${r.conversationId}`); else router.refresh();
  });
  return (
    <div className="card space-y-2">
      {!fixed && <div className="flex flex-wrap gap-2 text-sm" role="radiogroup" aria-label={t("Mode")}>{[["assistant", "Assistant"], ["writing", "Writing help"], ["tutor", "Tutor"]].map(([k, l]) => <label key={k} className="flex items-center gap-1"><input type="radio" name="mode" value={k} checked={mode === k} onChange={() => setMode(k)} /> {l}</label>)}</div>}
      {mode === "writing" && <select className="input max-w-xs" value={task} onChange={(e) => setTask(e.target.value)} aria-label={t("What to do")}>{Object.entries(TASKS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
      <textarea className="input min-h-28" value={text} onChange={(e) => setText(e.target.value)} maxLength={8000} placeholder={mode === "writing" ? t("Paste your writing here") : mode === "tutor" ? t("What would you like to understand?") : t("Ask a question")} aria-label={t("Your message")} data-testid="ai-input" />
      <div className="flex items-center gap-3"><button type="button" className="btn" disabled={pending || !text.trim()} onClick={send} data-testid="ai-send">{pending ? t("Thinking…") : t("Send")}</button>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}</div>
    </div>
  );
}
