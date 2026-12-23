"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Mode } from "@/lib/theme";
import type { DropItem } from "@/components/nav-dropdown";
import { ModeSwitch } from "./mode-switch";

export type SiteNav = ({ label: string; href: string } | { label: string; items: DropItem[] })[];

const Chevron = ({ open }: { open: boolean }) => (
  <svg width="16" height="16" viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"
    className={`transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-180" : ""}`}><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
);

/** The site menu on phones and tablets: one button that opens a panel; categories drop down inside it. */
export function MobileMenu({ nav, mode, modeNames, labels = { open: "Open menu", close: "Close menu", theme: "Theme" } }: { nav: SiteNav; mode: Mode; modeNames?: Record<Mode | "theme", string>; labels?: { open: string; close: string; theme: string } }) {
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);
  const close = () => setOpen(false);
  return (
    <div>
      <button type="button" aria-expanded={open} aria-controls="site-menu" onClick={() => setOpen((o) => !o)}
        className="grid h-11 w-11 place-items-center rounded-full border-[1.5px] border-[var(--s-ink)]">
        <span className="sr-only">{open ? labels.close : labels.open}</span>
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          {open ? <path d="M4 4l10 10M14 4L4 14" /> : <path d="M2 5h14M2 9h14M2 13h14" />}
        </svg>
      </button>
      {open && (
        <nav id="site-menu" aria-label="Main" className="absolute inset-x-0 top-full z-40 max-h-[calc(100dvh-4.5rem)] overflow-y-auto border-b border-[var(--s-line)] bg-[var(--s-paper)] px-5 pb-6 pt-2 shadow-[0_16px_30px_-20px_rgba(19,32,26,.45)]">
          <ul>
            {nav.map((n, ni) => (
              <li key={n.label} className="border-b border-[var(--s-line)] last:border-0">
                {"items" in n ? (
                  <>
                    <button type="button" aria-expanded={section === n.label} aria-controls={`m-${ni}`} onClick={() => setSection(section === n.label ? null : n.label)}
                      className="display flex w-full items-center justify-between py-3.5 text-left text-lg font-bold">
                      {n.label}<Chevron open={section === n.label} />
                    </button>
                    <ul id={`m-${ni}`} hidden={section !== n.label} className="mb-3 space-y-1 border-l-2 border-[var(--s-green)] pl-4">
                      {n.items.map((i) => (
                        <li key={i.href}>
                          {i.href.startsWith("/api/")
                            ? <a href={i.href} className="block py-2 font-semibold">{i.label}</a>
                            : <Link href={i.href} onClick={close} className="block py-2 font-semibold">{i.label}{i.hint && <span className="block text-sm font-normal text-[var(--s-ink-2)]">{i.hint}</span>}</Link>}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : <Link href={n.href} onClick={close} className="display block py-3.5 text-lg font-bold">{n.label}</Link>}
              </li>
            ))}
          </ul>
          <div className="mt-4 flex items-center justify-between gap-3"><span className="text-sm font-medium text-[var(--s-ink-2)]">{labels.theme}</span><ModeSwitch mode={mode} labels names={modeNames} /></div>
        </nav>
      )}
    </div>
  );
}
