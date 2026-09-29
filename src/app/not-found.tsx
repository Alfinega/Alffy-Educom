import Link from "next/link";

export const metadata = {
  title: "Page not found — Alffy Educom",
  description: "The page you are looking for does not exist.",
};

export default function NotFound() {
  return (
    <main className="flex min-h-full flex-1 items-center justify-center bg-zinc-50 px-6 font-sans dark:bg-black">
      <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-zinc-950">
        <p className="text-5xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          404
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Page not found
        </h1>
        <p className="mt-3 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
          This page doesn&apos;t exist or was moved. Try one of the sections
          below instead.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          {[
            { href: "/", label: "Home" },
            { href: "/platform", label: "Platform" },
            { href: "/pricing", label: "Pricing" },
            { href: "/about", label: "About" },
          ].map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="rounded-full border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-50 dark:hover:bg-zinc-900"
            >
              {l.label}
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
