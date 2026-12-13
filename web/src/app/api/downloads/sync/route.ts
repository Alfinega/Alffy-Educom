import { syncFromGitHub } from "@/lib/downloads";

// Copying installers (up to ~100 MB each) into Blob takes a while. Files already copied are skipped, so a retry carries on.
export const maxDuration = 300;

/**
 * Called by the "Release apps" GitHub Action after a release, to copy the installers onto this site.
 * Safe to call by anyone: it only ever copies the newest public release, and does nothing if that's done.
 */
export async function POST() {
  try {
    return Response.json(await syncFromGitHub());
  } catch (e) {
    return Response.json({ status: "error", message: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}

// Same thing over GET, so it can be run from a browser after a manual release.
export const GET = POST;
