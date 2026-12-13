"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Mode } from "@/lib/theme";
import { ModeSwitch } from "./mode-switch";

/** The site menu on phones: one button that opens the links as a full-width panel. */
export function MobileMenu({ links, mode }: { links: { href: string; label: string }[]; mode: Mode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);
  return (
    <div className="lg:hidden">
      <button type="button" aria-expanded={open} aria-controls="site-menu" onClick={() => setOpen((o) => !o)}
        className="grid h-11 w-11 place-items-center rounded-full border-[1.5px] border-[var(--s-ink)]">
        <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          {open ? <path d="M4 4l10 10M14 4L4 14" /> : <path d="M2 5h14M2 9h14M2 13h14" />}
        </svg>
      </button>
      {open && (
        <nav id="site-menu" aria-label="Main" className="absolute inset-x-0 top-full z-40 border-b border-[var(--s-line)] bg-[var(--s-paper)] px-5 pb-6 pt-2 shadow-[0_16px_30px_-20px_rgba(19,32,26,.45)]">
          <ul>
            {links.map((l) => (
              <li key={l.href} className="border-b border-[var(--s-line)] last:border-0">
                <Link href={l.href} onClick={() => setOpen(false)} className="display block py-3.5 text-lg font-bold">{l.label}</Link>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex items-center justify-between gap-3"><span className="text-sm font-medium text-[var(--s-ink-2)]">Theme</span><ModeSwitch mode={mode} labels /></div>
        </nav>
      )}
    </div>
  );
}
