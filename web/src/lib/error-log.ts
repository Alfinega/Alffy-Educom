/**
 * Error logging that never leaks details: one JSON line per error in the server log (Vercel's runtime logs),
 * keyed by the digest people see as "Reference" on error screens. No query strings, headers, cookies or bodies.
 */
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/[\r\n\t]+/g, " ").slice(0, n) : undefined);
/** Paths only: query strings can hold tokens or names. Long ids are cut so the log stays readable. */
export const safePath = (v: unknown) => clip(typeof v === "string" ? v.split(/[?#]/)[0] : undefined, 200);

export function logError(event: string, fields: Record<string, unknown>) {
  const line: Record<string, unknown> = { event, at: new Date().toISOString() };
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined || v === null || v === "") continue;
    line[k] = typeof v === "string" ? clip(v, k === "note" ? 500 : 300) : v;
  }
  console.error(`[educom] ${JSON.stringify(line)}`);
}
