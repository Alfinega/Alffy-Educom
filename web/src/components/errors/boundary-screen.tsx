"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ErrorScreen } from "./error-screen";
import { BackButton, ReportProblem, RetryButton, useLogError } from "./error-actions";

/** What error.tsx files show. Never shows the error's own message: only a reference to match the server log. */
export function BoundaryScreen({ error, retry, place }: { error: unknown; retry: () => void; place: "app" | "site" | "root" }) {
  useLogError(error);
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const f = () => setOnline(navigator.onLine);
    f();
    addEventListener("online", f);
    addEventListener("offline", f);
    return () => { removeEventListener("online", f); removeEventListener("offline", f); };
  }, []);
  const e = error instanceof Error ? (error as Error & { digest?: string }) : null;
  const digest = e?.digest ?? null;
  // A new version went live while this screen was open: its old script files are gone.
  const stale = !!e && /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(`${e.name} ${e.message}`);
  const home = place === "site" ? { href: "/", label: "Home page" } : { href: "/start", label: "Back to EDUCOM" };

  if (!online) return (
    <ErrorScreen code="Offline" title="You're offline" tone="warn" fullPage={place === "root"}
      actions={<><RetryButton retry={retry} /><Link href="/offline" className="btn-secondary">What works offline</Link></>}>
      <p>This screen needs a connection to load. Pages you&apos;ve opened before still work, and changes you make are kept on this device until you&apos;re back online.</p>
    </ErrorScreen>
  );
  if (stale) return (
    <ErrorScreen code="Updated" title="EDUCOM was just updated" fullPage={place === "root"}
      actions={<button type="button" className="btn" onClick={() => location.reload()}>Reload</button>}>
      <p>A newer version is ready. Reload to carry on; nothing you saved is lost.</p>
    </ErrorScreen>
  );
  return (
    <ErrorScreen code="Error 500" title="Something went wrong" tone="error" reference={digest} fullPage={place === "root"}
      actions={<><RetryButton retry={retry} /><BackButton fallback={home.href} /><Link href={home.href} className="btn-secondary">{home.label}</Link><ReportProblem digest={digest ?? undefined} /></>}>
      <p>We couldn&apos;t load this. It&apos;s been logged for our team. Try again in a moment; if it keeps happening, report it and quote the reference below.</p>
    </ErrorScreen>
  );
}
