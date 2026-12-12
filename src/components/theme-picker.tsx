"use client";
import { useState } from "react";
import { ACCENTS, ACCENT_COOKIE, MODES, MODE_COOKIE, type Accent, type Mode } from "@/lib/theme";

const year = 60 * 60 * 24 * 365;
const setCookie = (k: string, v: string) => { document.cookie = `${k}=${v}; path=/; max-age=${year}; samesite=lax`; };
const LABEL: Record<Mode, string> = { light: "Light", dark: "Dark", system: "Device" };

/** Light / dark / follow the device, plus an accent colour. Applied at once and remembered on this device. */
export function ThemePicker({ mode: m0, accent: a0 }: { mode: Mode; accent: Accent }) {
  const [mode, setMode] = useState(m0), [accent, setAccent] = useState(a0);
  const pickMode = (m: Mode) => {
    setMode(m); setCookie(MODE_COOKIE, m);
    const root = document.documentElement;
    root.setAttribute("data-mode", m);
    root.setAttribute("data-theme", m === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : m);
  };
  const pickAccent = (a: Accent) => { setAccent(a); setCookie(ACCENT_COOKIE, a); document.documentElement.setAttribute("data-accent", a); };
  return (
    <div className="space-y-2" data-testid="theme-picker">
      <div className="flex rounded-lg border border-stone-200 p-0.5 text-xs" role="radiogroup" aria-label="Theme">
        {MODES.map((x) => (
          <button key={x} type="button" role="radio" aria-checked={mode === x} onClick={() => pickMode(x)}
            className={`flex-1 rounded-md px-2 py-1 ${mode === x ? "bg-brand-600 text-white" : "text-stone-600 hover:bg-stone-100"}`}>{LABEL[x]}</button>
        ))}
      </div>
      <div className="flex gap-2" role="radiogroup" aria-label="Accent colour">
        {ACCENTS.map((a) => (
          <button key={a.id} type="button" role="radio" aria-checked={accent === a.id} aria-label={a.label} title={a.label} onClick={() => pickAccent(a.id)}
            className={`h-6 w-6 rounded-full ring-offset-2 ring-offset-white ${accent === a.id ? "ring-2 ring-stone-500" : ""}`} style={{ backgroundColor: a.swatch }} />
        ))}
      </div>
    </div>
  );
}
