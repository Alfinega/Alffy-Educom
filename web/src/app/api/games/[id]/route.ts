import { getCtx } from "@/lib/auth";
import { gameView } from "@/lib/games";
import { errorMessage } from "@/lib/app-api";

export const dynamic = "force-dynamic";

/** The live game screen polls this every second or two (C-EDU-081). Each person sees only what they may. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getCtx();
  if (!ctx) return Response.json({ error: "Please sign in again." }, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return Response.json({ error: "Game not found." }, { status: 404 });
  try {
    return Response.json(await gameView(ctx, id), { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return Response.json({ error: errorMessage(e) }, { status: 403 });
  }
}
