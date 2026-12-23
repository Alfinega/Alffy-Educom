"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { isCurrent, isHere } from "@/lib/nav";
import { useT } from "@/lib/i18n-client";

type Groups = { label: string; items: { href: string; label: string }[] }[];

const Chevron = ({ open }: { open: boolean }) => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
    className={`transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-180" : ""}`}><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
);

/**
 * Sidebar and phone drawer: one drop-down per category, and only one open at a time (opening a category folds
 * the one that was open). The category holding the current page starts open, and opens again after each new page.
 */
export function SideNav({ groups }: { groups: Groups }) {
  const t = useT();
  const path = usePathname();
  const current = groups.find((g) => g.items.some((i) => isHere(path, i.href)))?.label ?? null;
  // The person's choice only counts on the page where they made it; a new page falls back to its own category.
  const [chosen, setChosen] = useState<{ at: string; label: string | null } | null>(null);
  const openLabel = chosen && chosen.at === path ? chosen.label : current;
  return (
    <nav aria-label={t("Main")} className="-mx-1 flex flex-1 flex-col gap-1 overflow-y-auto px-1" data-testid="side-nav">
      {groups.map((g) => {
        const open = openLabel === g.label;
        const id = `side-${g.label.toLowerCase()}`;
        return (
          <div key={g.label}>
            <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setChosen({ at: path, label: open ? null : g.label })}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-semibold hover:bg-stone-100 ${g.label === current ? "text-ink" : "text-stone-600"}`}>
              {g.label}<Chevron open={open} />
            </button>
            <ul id={id} hidden={!open} className="mb-1 ms-3 border-s border-stone-200 ps-2">
              {g.items.map((i) => {
                const here = isCurrent(path, i.href, g.items);
                return (
                  <li key={i.href}>
                    <Link href={i.href} aria-current={here ? "page" : undefined}
                      className={`block rounded-lg px-3 py-1.5 text-sm ${here ? "bg-brand-50 font-medium text-brand-700" : "text-stone-600 hover:bg-stone-100"}`}>{i.label}</Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}
