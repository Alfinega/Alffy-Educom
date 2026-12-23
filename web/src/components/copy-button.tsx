"use client";
import { useState } from "react";
import { useT } from "@/lib/i18n-client";

/** Copies text (e.g. a two-step key) to the clipboard and says so. */
export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const t = useT();
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn-secondary btn-sm" onClick={() => { navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 2000); }); }}>
      {done ? t("Copied") : label}
    </button>
  );
}
