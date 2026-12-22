import { getCtx } from "@/lib/auth";
import { isSystemStaff } from "@/lib/chain-rules";
import { UserError } from "@/lib/errors";
import { govExport } from "@/lib/integrations";

export const runtime = "nodejs";

/** The released file for an approved government request (C-EDU-057). EDUCOM staff only; every download is logged. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getCtx();
  if (!ctx) return new Response("Sign in first.", { status: 401 });
  if (!isSystemStaff(ctx.user.systemRole) || ctx.impersonation) return new Response("Not allowed.", { status: 403 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found.", { status: 404 });
  try {
    const { body, filename } = await govExport(ctx, id);
    return new Response(body, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${filename}"`, "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof UserError) return new Response(e.message, { status: 409 });
    throw e;
  }
}
