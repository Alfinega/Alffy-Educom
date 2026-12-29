import { z } from "zod";
import { getCtx } from "@/lib/auth";
import { recordingOffered, watchable } from "@/lib/lesson-recordings";
import { piecesFor, readRange } from "@/lib/recording-rules";
import { getPart } from "@/lib/recording-store";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** A recorded lesson's video (C-EDU-125), for the class it was for. The same "not found" for everyone else and while recording is off. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const none = () => new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  if (!recordingOffered()) return none();
  const id = z.uuid().safeParse((await params).id);
  const ctx = id.success ? await getCtx() : null;
  const found = ctx && id.success ? await watchable(ctx, id.data) : null;
  if (!found) return none();
  const { r, parts } = found;
  const total = parts.reduce((n, p) => n + p.bytes, 0);
  const headers: Record<string, string> = {
    "content-type": r.mime, "accept-ranges": "bytes", "cache-control": "private, no-store", "content-disposition": "inline", "x-content-type-options": "nosniff",
    "cross-origin-resource-policy": "same-origin",
  };
  const range = readRange(req.headers.get("range"), total);
  if (range === "bad") return new Response(null, { status: 416, headers: { ...headers, "content-range": `bytes */${total}` } });
  const { from, to } = range ?? { from: 0, to: total - 1 };
  const todo = piecesFor(parts, from, to);
  let i = 0;
  // One piece at a time, only as fast as the player takes them.
  const stream = new ReadableStream<Uint8Array>({
    async pull(ctl) {
      const p = todo[i++];
      if (!p) { ctl.close(); return; }
      ctl.enqueue((await getPart(r.id, p.seq)).subarray(p.from, p.to + 1));
    },
  });
  headers["content-length"] = String(to - from + 1);
  if (range) headers["content-range"] = `bytes ${from}-${to}/${total}`;
  return new Response(stream, { status: range ? 206 : 200, headers });
}
