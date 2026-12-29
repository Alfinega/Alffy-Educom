import { z } from "zod";
import { getCtx, Forbidden } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { recordingOffered, savePart, startRecording, stopRecording } from "@/lib/lesson-recordings";
import { PART_MAX } from "@/lib/recording-rules";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Recording a lesson (C-EDU-125). Answers "not found" to everyone while EDUCOM's own switch is off. */
const fail = (error: string, status: number) => Response.json({ error }, { status, headers: { "cache-control": "no-store" } });
const body = z.discriminatedUnion("op", [
  z.object({ op: z.literal("start"), mime: z.enum(["video/webm", "video/mp4"]) }),
  z.object({ op: z.literal("stop"), id: z.uuid() }),
]);

async function guarded(req: Request, params: Promise<{ id: string }>, run: (ctx: NonNullable<Awaited<ReturnType<typeof getCtx>>>, classId: string) => Promise<unknown>) {
  if (!recordingOffered()) return fail("Not found", 404);
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return fail("Not allowed.", 403);
  const ctx = await getCtx();
  if (!ctx) return fail("Please sign in again.", 401);
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return fail("Lesson not found", 404);
  try {
    return Response.json(await run(ctx, id.data), { headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof Forbidden) return fail(e.message, 403);
    if (e instanceof UserError) return fail(e.message, 409);
    if (e instanceof z.ZodError) return fail("That request wasn't understood.", 400);
    console.error("lesson recording", e);
    return fail("Something went wrong. Try again.", 500);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return guarded(req, params, async (ctx, classId) => {
    const v = body.parse(await req.json().catch(() => null));
    if (v.op === "start") return { id: (await startRecording(ctx, classId, v.mime)).id };
    await stopRecording(ctx, classId, v.id);
    return { ok: true };
  });
}

/** One piece of the recording: ?r= the recording, ?n= its place in the order. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return guarded(req, params, async (ctx, classId) => {
    const q = new URL(req.url).searchParams;
    const v = z.object({ r: z.uuid(), n: z.coerce.number().int().min(0).max(100_000) }).parse({ r: q.get("r"), n: q.get("n") });
    if (Number(req.headers.get("content-length") ?? 0) > PART_MAX) throw new UserError("That piece of the recording is empty or too big.");
    return savePart(ctx, classId, v.r, v.n, Buffer.from(await req.arrayBuffer()));
  });
}
