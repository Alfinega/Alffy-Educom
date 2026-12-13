import { syncUpdates } from "@/lib/app-updates";

export const maxDuration = 300;

/**
 * Called by the "Publish app update" GitHub Action. Safe to call by anyone: it only copies the newest
 * public ota-* release of this repository, and does nothing if that's done already.
 */
export async function POST() {
  try {
    return Response.json(await syncUpdates());
  } catch (e) {
    return Response.json({ status: "error", message: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}

export const GET = POST;
