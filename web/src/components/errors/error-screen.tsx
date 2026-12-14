import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";

/**
 * One look for every error and status page (not found, no access, session ended, something went wrong,
 * maintenance). Works inside the signed-in shell, inside the EDUCOM apps (no site chrome) and on its own.
 *
 * The meta tag tells the offline service worker (public/sw.js) never to save this screen in place of a real page.
 */
export type ErrorTone = "info" | "warn" | "error";

export function ErrorScreen({
  code, title, children, actions, reference, tone = "info", fullPage = false,
}: {
  /** Short label over the title, e.g. "Error 404" or "Maintenance". */
  code: string;
  title: string;
  children?: React.ReactNode;
  actions?: React.ReactNode;
  /** A reference people can quote to support. Never an internal message. */
  reference?: string | null;
  tone?: ErrorTone;
  /** Stand-alone page (no app shell or site header around it). */
  fullPage?: boolean;
}) {
  const pill = tone === "error" ? "bg-red-50 text-red-700 border-red-200" : tone === "warn" ? "bg-amber-50 text-amber-800 border-amber-200" : "bg-brand-50 text-brand-700 border-brand-100";
  const body = (
    <section className="card mx-auto w-full max-w-lg text-center" aria-labelledby="error-title" data-educom-error={code}>
      <meta name="educom-error" content={code} />
      <meta name="robots" content="noindex" />
      <Link href={fullPage ? "/" : "/start"} className="mx-auto mb-4 block w-fit" aria-label="EDUCOM"><BrandLogo size={fullPage ? 56 : 44} className="rounded-xl" /></Link>
      <p className={`mx-auto inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${pill}`}>{code}</p>
      <h1 id="error-title" className="h1 mt-3">{title}</h1>
      {children && <div className="muted mx-auto mt-2 max-w-md space-y-2 leading-6">{children}</div>}
      {actions && <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{actions}</div>}
      {reference && <p className="mt-5 text-xs text-stone-500">Reference: <code className="select-all rounded bg-stone-100 px-1.5 py-0.5 font-mono">{reference}</code></p>}
    </section>
  );
  if (!fullPage) return <div className="px-1 py-8 sm:py-14">{body}</div>;
  return <main id="main" className="grid min-h-screen place-items-center bg-gradient-to-br from-brand-50 to-stone-100 p-4 sm:p-6">{body}</main>;
}
