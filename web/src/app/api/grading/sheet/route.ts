import { z } from "zod";
import { Forbidden, getCtx } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { marksWorkbook } from "@/lib/marks-import";

const query = z.object({ term: z.uuid(), stream: z.uuid(), subject: z.uuid() });

/** One class's mark sheet as an Excel file to fill in and bring back (C-EDU-121). Only for whoever may enter those marks. */
export async function GET(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return new Response("Sign in first.", { status: 401 });
  const q = query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return new Response("Choose a term, class and subject.", { status: 400 });
  try {
    const { file, name } = await marksWorkbook(ctx, { termId: q.data.term, streamId: q.data.stream, subjectId: q.data.subject });
    return new Response(new Uint8Array(file), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof Forbidden) return new Response(e.message, { status: 403 });
    if (e instanceof UserError) return new Response(e.message, { status: 422 });
    throw e;
  }
}
