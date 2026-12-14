"use client";
import { useEffect } from "react";
import { sendErrorReport } from "@/components/errors/error-actions";

/**
 * Last resort, when the root layout itself fails. It replaces the whole document, so it carries its own
 * styles (the app's CSS may not be there) and follows the saved light/dark choice or the device.
 */
const CSS = `
:root{color-scheme:light dark;--bg:#fafaf9;--card:#fff;--ink:#14201a;--muted:#57534e;--line:#e7e5e4;--brand:#17724a}
[data-theme=dark]{--bg:#0f1311;--card:#161c19;--ink:#e7ece9;--muted:#9ca8a1;--line:#29322e}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#0f1311;--card:#161c19;--ink:#e7ece9;--muted:#9ca8a1;--line:#29322e}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:1rem;background:var(--bg);color:var(--ink);font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:30rem;width:100%;text-align:center;background:var(--card);border:1px solid var(--line);border-radius:.9rem;padding:2rem 1.5rem}
img{border-radius:.8rem}.pill{display:inline-block;margin-top:1rem;font-size:.72rem;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:#b91c1c;border:1px solid #fecaca;border-radius:999px;padding:.1rem .6rem}
h1{font-size:1.45rem;margin:.75rem 0 .4rem}p{color:var(--muted);line-height:1.55;margin:.4rem 0}
.row{display:flex;gap:.5rem;justify-content:center;flex-wrap:wrap;margin-top:1.25rem}
button,a.b{font:inherit;font-size:.9rem;font-weight:500;border-radius:.5rem;padding:.5rem .9rem;cursor:pointer;text-decoration:none}
button{background:var(--brand);color:#fff;border:0}a.b{color:var(--ink);border:1px solid var(--line)}
code{font-family:ui-monospace,monospace;font-size:.8rem}`;
const THEME = `(function(){try{var m=document.cookie.match(/(?:^|; )educom-theme=(light|dark)/);if(m)document.documentElement.dataset.theme=m[1]}catch(e){}})()`;

export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;
  useEffect(() => { sendErrorReport({ kind: "boundary", digest, message: digest ? undefined : String(error instanceof Error ? error.message : error).slice(0, 300) }); }, [error, digest]);
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="educom-error" content="500" />
        <meta name="robots" content="noindex" />
        <title>Something went wrong · EDUCOM</title>
        <script dangerouslySetInnerHTML={{ __html: THEME }} />
        <style dangerouslySetInnerHTML={{ __html: CSS }} />
      </head>
      <body>
        <main>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/alffy-icon.svg" width={56} height={56} alt="" />
          <div><span className="pill">Error 500</span></div>
          <h1>Something went wrong</h1>
          <p>EDUCOM couldn&apos;t load. It&apos;s been logged for our team. Try again in a moment.</p>
          <div className="row">
            <button type="button" onClick={() => retry()}>Try again</button>
            <a className="b" href="/start">Back to EDUCOM</a>
          </div>
          {digest && <p style={{ marginTop: "1.25rem", fontSize: ".75rem" }}>Reference: <code>{digest}</code></p>}
        </main>
      </body>
    </html>
  );
}
