import Link from "next/link";

const columns = [
  {
    title: "Platform",
    links: [
      { href: "/platform", label: "All modules" },
      { href: "/pricing", label: "Pricing" },
      { href: "/safety", label: "Safety & compliance" },
      { href: "/security", label: "Security" },
    ],
  },
  {
    title: "Who it's for",
    links: [
      { href: "/institutions", label: "Institutions" },
      { href: "/about", label: "About" },
      { href: "/signin", label: "Sign in" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-zinc-200 dark:border-zinc-800">
      <div className="mx-auto max-w-6xl px-6 py-12">
        <div className="grid gap-10 md:grid-cols-[1fr_1fr_1fr]">
          <div>
            <p className="font-semibold text-zinc-900 dark:text-zinc-50">
              Alffy Educom
            </p>
            <p className="mt-2 max-w-xs text-sm text-zinc-600 dark:text-zinc-400">
              The international education management system — owned, run,
              maintained and powered by Alffy Alfinega.
            </p>
          </div>
          {columns.map((col) => (
            <div key={col.title}>
              <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                {col.title}
              </p>
              <ul className="mt-3 space-y-2">
                {col.links.map((l) => (
                  <li key={l.href + l.label}>
                    <Link
                      href={l.href}
                      className="text-sm text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-50"
                    >
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className="mt-10 border-t border-zinc-200 pt-6 text-sm text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
          © 2026 Alfinega. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
