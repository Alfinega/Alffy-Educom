"use client";
import { useState } from "react";
import { MODES, type Mode } from "@/lib/theme";
import { applyMode } from "@/lib/theme-client";

const LABEL: Record<Mode, string> = { light: "Light", dark: "Dark", system: "Device" };
const ICON: Record<Mode, React.ReactNode> = {
  light: <><circle cx="9" cy="9" r="3.2" /><path d="M9 1.8v1.8M9 14.4v1.8M1.8 9h1.8M14.4 9h1.8M3.9 3.9l1.3 1.3M12.8 12.8l1.3 1.3M3.9 14.1l1.3-1.3M12.8 5.2l1.3-1.3" /></>,
  dark: <path d="M14.8 11.2A6.3 6.3 0 0 1 6.8 3.2a6.3 6.3 0 1 0 8 8Z" />,
  system: <><rect x="2.2" y="3" width="13.6" height="9.4" rx="1.4" /><path d="M6.5 15.4h5M9 12.4v3" /></>,
};

/**
 * Light, dark or follow the device, for the public website. It writes the same setting as the
 * app's appearance picker, so a school's choice carries across both.
 */
export function ModeSwitch({ mode: m0, labels = false, names }: { mode: Mode; labels?: boolean; names?: Record<Mode | "theme", string> }) {
  const name = (m: Mode) => names?.[m] ?? LABEL[m];
  const [mode, setMode] = useState(m0);
  return (
    <div role="radiogroup" aria-label={names?.theme ?? "Theme"} className="inline-flex rounded-full border-[1.5px] border-[var(--s-line)] p-0.5">
      {MODES.map((m) => (
        <button key={m} type="button" role="radio" aria-checked={mode === m} title={name(m)} onClick={() => { setMode(m); applyMode(m); }}
          className={`flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-sm font-medium ${mode === m ? "bg-[var(--s-ink)] text-[var(--s-paper)]" : "text-[var(--s-ink-2)] hover:text-[var(--s-ink)]"}`}>
          <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICON[m]}</svg>
          <span className={labels ? "" : "sr-only"}>{name(m)}</span>
        </button>
      ))}
    </div>
  );
}
