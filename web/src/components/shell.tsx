"use client";
import { useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { SIDEBAR_COOKIE } from "@/lib/theme";
import { useT } from "@/lib/i18n-client";

const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden><path d={d} /></svg>;

/**
 * App frame. Desktop: a sidebar that can be hidden and shown (remembered on this device).
 * Phones and tablets: the sidebar becomes a drawer behind a menu button and closes after you pick a page.
 * The top bar stays pinned while you scroll. Every page is reached from the sidebar, grouped by category.
 */
export function Shell({ sidebar, top, banner, children, collapsed: c0 }: { sidebar: ReactNode; top: ReactNode; banner?: ReactNode; children: ReactNode; collapsed: boolean }) {
  const t = useT();
  const [collapsed, setCollapsed] = useState(c0);
  const path = usePathname();
  const [drawerAt, setDrawerAt] = useState<string | null>(null);
  const drawer = drawerAt === path; // navigating away closes it
  const toggle = () => {
    const v = !collapsed;
    setCollapsed(v);
    document.cookie = `${SIDEBAR_COOKIE}=${v ? "hidden" : "shown"}; path=/; max-age=31536000; samesite=lax`;
  };
  return (
    <div className="flex min-h-screen">
      {drawer && <button type="button" aria-label={t("Close menu")} className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setDrawerAt(null)} />}
      <aside id="sidebar" data-testid="sidebar" aria-label={t("Main menu")}
        className={`fixed inset-y-0 start-0 z-40 flex w-64 flex-col border-e border-stone-200 bg-white p-4 transition-[transform,visibility] duration-200
          lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${drawer ? "visible translate-x-0 shadow-xl" : "invisible -translate-x-full rtl:translate-x-full lg:visible lg:rtl:translate-x-0"} ${collapsed ? "lg:hidden" : "lg:flex"}`}>
        {sidebar}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center gap-2 border-b border-stone-200 bg-white/95 px-3 py-2 backdrop-blur sm:px-6 sm:py-3">
          <button type="button" className="btn-secondary btn-sm lg:hidden" aria-label={t("Open menu")} aria-controls="sidebar" aria-expanded={drawer} onClick={() => setDrawerAt(path)} data-testid="menu-button">
            <Icon d="M4 6h16M4 12h16M4 18h16" />
          </button>
          <button type="button" className="btn-secondary btn-sm hidden lg:inline-flex" aria-label={collapsed ? t("Show sidebar") : t("Hide sidebar")} aria-controls="sidebar" aria-expanded={!collapsed} onClick={toggle} data-testid="sidebar-toggle" title={collapsed ? t("Show sidebar") : t("Hide sidebar")}>
            <Icon d={collapsed ? "M4 6h16M4 12h16M4 18h16" : "M15 18l-6-6 6-6"} />
          </button>
          <div className="flex min-w-0 flex-1 items-center justify-between gap-3">{top}</div>
        </header>
        {banner}
        <main className="mx-auto w-full max-w-6xl flex-1 p-3 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
