"use client";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/**
 * The public website's header row (C-EDU-095). It spans the full width of the screen, keeps every menu label on one line
 * and never lets the menu run under the logo. If the whole menu does not fit (a narrow screen, or a language with long
 * words), it switches to the menu button instead of squeezing. It measures the real widths, so it works the same in
 * every language. When it is tight, the theme switch leaves the header first (it is always in the footer and the phone
 * menu); only if the menu still does not fit does the menu button take over. Before the page's script runs, a plain
 * breakpoint decides.
 */
export function FitHeader({ logo, nav, labels, theme, extras, lang, cta, menu }: {
  logo: ReactNode; nav: ReactNode; labels: { text: string; drop: boolean }[]; theme: ReactNode; extras: ReactNode; lang: ReactNode; cta: ReactNode; menu: ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null), logoR = useRef<HTMLDivElement>(null), langR = useRef<HTMLDivElement>(null), ctaR = useRef<HTMLDivElement>(null);
  const navM = useRef<HTMLDivElement>(null), extrasM = useRef<HTMLDivElement>(null), themeM = useRef<HTMLDivElement>(null);
  // null: not measured yet; 0: everything fits; 1: everything but the theme switch fits; 2: menu button.
  const [level, setLevel] = useState<0 | 1 | 2 | null>(null);
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const w = (r: { current: HTMLElement | null }) => r.current?.getBoundingClientRect().width ?? 0;
    const measure = () => {
      const cs = getComputedStyle(el);
      const room = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      // logo + menu + language + sign-in + button, with the gaps between them and a little slack; then the theme switch.
      const base = w(logoR) + w(navM) + w(langR) + w(extrasM) + w(ctaR) + 24 + 24 + 16 + 16;
      setLevel(window.innerWidth < 768 || base > room ? 2 : base + w(themeM) + 8 > room ? 1 : 0);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    document.fonts?.ready.then(measure);
    return () => ro.disconnect();
  }, [labels]);
  const compact = level === null ? null : level === 2;
  const show = (wide: string, narrow: string, auto: string) => compact === null ? auto : compact ? narrow : wide;
  return (
    <div ref={row} data-fit={level ?? undefined} className="relative flex w-full items-center gap-6 px-5 py-3.5 sm:px-8 lg:py-4">
      <div ref={logoR} className="shrink-0">{logo}</div>
      <nav aria-label="Main" className={`${show("flex", "hidden", "hidden xl:flex")} min-w-0 items-center gap-1 whitespace-nowrap text-[0.95rem] font-medium`}>{nav}</nav>
      <div className="ms-auto flex shrink-0 items-center gap-2 whitespace-nowrap">
        <div ref={langR} className="shrink-0">{lang}</div>
        <div className={level === 0 ? "flex" : level === null ? "hidden 2xl:flex" : "hidden"}>{theme}</div>
        <div className={`${show("flex", "hidden", "hidden xl:flex")} items-center gap-2`}>{extras}</div>
        <div ref={ctaR} className="shrink-0">{cta}</div>
        <div className={show("hidden", "block", "xl:hidden")}>{menu}</div>
      </div>
      {/* Copies used only to measure how wide the full menu would be; never seen or reached. */}
      <div aria-hidden="true" inert className="pointer-events-none invisible absolute start-0 top-0 -z-10 h-0 w-0 overflow-hidden">
        <div className="flex w-max">
        <div ref={navM} className="flex items-center gap-1 whitespace-nowrap text-[0.95rem] font-medium">
          {labels.map((l, i) => <span key={i} className="flex items-center gap-1.5 px-3 py-2">{l.text}{l.drop && <span className="inline-block w-4" />}</span>)}
        </div>
        <div ref={extrasM} className="flex items-center gap-2 whitespace-nowrap">{extras}</div>
        <div ref={themeM} className="flex">{theme}</div>
        </div>
      </div>
    </div>
  );
}
