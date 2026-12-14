export const dynamic = "force-dynamic";

/** Which build of the website is live, so open pages can say "A new version of EDUCOM is ready". */
export function GET() {
  return Response.json({ version: process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "dev" }, { headers: { "cache-control": "no-store" } });
}
