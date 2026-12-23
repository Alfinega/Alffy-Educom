import { z } from "zod";
import { getT } from "@/lib/i18n";
import { getCtx } from "@/lib/auth";
import { feed, markRead } from "@/lib/notifications";
import { decidePrompt } from "@/lib/sign-in-prompt";
import { errorMessage } from "@/lib/app-api";
import { syncWaiting } from "@/lib/notify-events";
import { touchSeen } from "@/lib/presence";

export const dynamic = "force-dynamic";

/** The website's bell: notifications, the unread count, and any sign-in waiting for an answer. Polled by the page. */
export async function GET() {
  const ctx = await getCtx();
  if (!ctx) return Response.json({ error: "Please sign in again." }, { status: 401 });
  await syncWaiting(ctx);
  // The bell polls on every page, so it also marks the person as online for chat (C-EDU-058); never in a support sign-in.
  if (!ctx.impersonation) await touchSeen(ctx.user.id);
  return Response.json(await feed(ctx.user.id, 30, (await getT()).t), { headers: { "cache-control": "no-store" } });
}

const body = z.union([
  z.object({ read: z.union([z.literal("all"), z.array(z.uuid()).max(100)]) }),
  z.object({ prompt: z.uuid(), answer: z.union([z.number().int().min(10).max(99), z.literal("deny")]) }),
]);

export async function POST(req: Request) {
  // Same-site only (the bell calls this from the page).
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return Response.json({ error: "Not allowed." }, { status: 403 });
  const ctx = await getCtx();
  if (!ctx) return Response.json({ error: "Please sign in again." }, { status: 401 });
  const v = body.safeParse(await req.json().catch(() => null));
  if (!v.success) return Response.json({ error: "Nothing to do." }, { status: 400 });
  try {
    if ("read" in v.data) { await markRead(ctx.user.id, v.data.read); return Response.json({ ok: true }); }
    return Response.json(await decidePrompt(ctx, v.data.prompt, v.data.answer, "web"));
  } catch (e) {
    return Response.json({ error: errorMessage(e) }, { status: 400 });
  }
}
