/** Connection check for the offline banner: answers instantly and is never cached. */
export function GET() {
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
