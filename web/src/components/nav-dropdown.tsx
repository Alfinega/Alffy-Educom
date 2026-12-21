"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

export type DropItem = { href: string; label: string; hint?: string };

const Chevron = ({ open }: { open: boolean }) => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
    className={`transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-180" : ""}`}>
    <path d="M2.5 4.5 6 8l3.5-3.5" />
  </svg>
);

/**
 * One category in a top navigation bar: a button that drops down a list of links.
 * Follows the disclosure pattern for site navigation: Tab moves through the links, arrow keys work too,
 * Escape closes it and puts focus back on the button, and a click outside or a new page closes it.
 */
export function NavDropdown({ label, items, active, classes, align = "left" }: {
  label: string;
  items: DropItem[];
  active?: boolean;
  align?: "left" | "right";
  classes: { button: string; buttonActive?: string; panel: string; item: string; itemActive: string; hint?: string };
}) {
  const path = usePathname();
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === path; // following a link closes it
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpenAt(null); };
    const focusAway = (e: FocusEvent) => { if (e.target instanceof Node && !root.current?.contains(e.target)) setOpenAt(null); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", focusAway);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("focusin", focusAway); };
  }, [open]);

  const links = () => Array.from(root.current?.querySelectorAll<HTMLAnchorElement>("[data-drop-item]") ?? []);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && open) { e.preventDefault(); setOpenAt(null); button.current?.focus(); return; }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    if (!open) { setOpenAt(path); requestAnimationFrame(() => links()[e.key === "ArrowUp" || e.key === "End" ? links().length - 1 : 0]?.focus()); return; }
    const all = links(), i = all.indexOf(document.activeElement as HTMLAnchorElement);
    const next = e.key === "Home" ? 0 : e.key === "End" ? all.length - 1 : e.key === "ArrowDown" ? (i + 1) % all.length : (i - 1 + all.length) % all.length;
    all[next]?.focus();
  };

  const body = (i: DropItem) => <><span className="block">{i.label}</span>{i.hint && <span className={`block ${classes.hint ?? ""}`}>{i.hint}</span>}</>;

  return (
    <div ref={root} className="relative" onKeyDown={onKey}>
      <button ref={button} type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpenAt(open ? null : path)}
        className={`${classes.button} ${active ? classes.buttonActive ?? "" : ""}`}>
        {label}<Chevron open={open} />
      </button>
      <ul id={id} hidden={!open} className={`${classes.panel} ${align === "right" ? "right-0" : "left-0"}`}>
        {items.map((i) => {
          const under = (h: string) => h === path || (!h.includes("#") && path.startsWith(h + "/"));
          // The closest match wins, so /curriculum/topics doesn't also mark /curriculum.
          const here = under(i.href) && !items.some((o) => o.href.length > i.href.length && o.href.startsWith(i.href + "/") && under(o.href));
          return (
            <li key={i.href}>
              {/* API files are not pages, so they get a plain link */}
              {i.href.startsWith("/api/")
                ? <a href={i.href} data-drop-item className={classes.item}>{body(i)}</a>
                : <Link href={i.href} data-drop-item aria-current={here ? "page" : undefined} onClick={() => setOpenAt(null)}
                    className={`${classes.item} ${here ? classes.itemActive : ""}`}>{body(i)}</Link>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
