"use client";

import Link from "next/link";

// Root-level failure (layout itself crashed) — must render its own <html>/<body>.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="min-h-full font-sans">
        <main
          style={{
            display: "flex",
            minHeight: "100vh",
            alignItems: "center",
            justifyContent: "center",
            background: "#fafafa",
          }}
        >
          <div style={{ textAlign: "center", maxWidth: 420, padding: 32 }}>
            <h1 style={{ fontSize: 24, fontWeight: 700 }}>
              Alffy Educom is unavailable
            </h1>
            <p style={{ marginTop: 12, color: "#52525b" }}>
              A critical error occurred
              {error.digest ? ` (ref ${error.digest})` : ""}. Please reload the
              page.
            </p>
            <div style={{ marginTop: 24, display: "flex", gap: 12, justifyContent: "center" }}>
              <button
                type="button"
                onClick={reset}
                style={{
                  borderRadius: 999,
                  background: "#4f39f6",
                  color: "#fff",
                  padding: "8px 20px",
                  fontSize: 14,
                  border: "none",
                  cursor: "pointer",
                }}
              >
                Reload
              </button>
              <Link href="/" style={{ color: "#4f39f6", fontSize: 14, alignSelf: "center" }}>
                Back to home
              </Link>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
