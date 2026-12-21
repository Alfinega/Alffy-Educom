import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { getCtx } from "@/lib/auth";
import { streamsOf } from "@/lib/queries";
import { gradableScope } from "@/lib/scope";
import { unebPack, upperStreams } from "@/lib/uneb";
import { packCsv } from "@/lib/uneb-pack";
import { audit } from "@/lib/audit";
import { z } from "zod";

const query = z.object({ year: z.uuid(), stream: z.uuid() });

/** The UNEB pack of an S3 or S4 class as CSV (C-EDU-025). Same people as the page: anyone who can publish grades. */
export async function GET(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return new Response("Sign in first.", { status: 401 });
  if (!ctx.perms.has("grades.publish")) return new Response("Not allowed.", { status: 403 });
  const q = query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return new Response("Choose a year and a class.", { status: 400 });
  const year = await db.query.academicYears.findFirst({ where: and(eq(s.academicYears.id, q.data.year), eq(s.academicYears.schoolId, ctx.school.id)) });
  const stream = (await upperStreams(ctx.school.id, await streamsOf(ctx.school.id))).find((x) => x.id === q.data.stream);
  if (!year || !stream) return new Response("Not found.", { status: 404 });
  const pack = await unebPack(ctx.school.id, stream, year.id, ctx.school.settings.uneb);
  const centre = (stream.campusId ? (await db.query.campuses.findFirst({ where: eq(s.campuses.id, stream.campusId) }))?.unebCentreNo : null) ?? ctx.school.unebCentreNo ?? null;
  await audit(ctx, "uneb.export", "stream", stream.id, { year: year.name, candidates: pack.rows.length, scope: (await gradableScope(ctx)) === null ? "school" : "department" });
  const name = `uneb-ca-${stream.level}-${stream.name}-${year.name}`.toLowerCase().replace(/[^a-z0-9-]+/g, "-");
  return new Response(packCsv(pack.rows, pack.subjects, pack.terms, centre), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}.csv"`, "cache-control": "no-store" },
  });
}
