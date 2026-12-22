import { and, eq } from "drizzle-orm";
import writeExcelFile from "write-excel-file/node";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { audit } from "@/lib/audit";
import { exportCapRefusal, recordCapRefusal } from "@/lib/export-guard";
import { getCtx } from "@/lib/auth";
import { streamsOf } from "@/lib/queries";
import { gradableScope } from "@/lib/scope";
import { unebPack, upperStreams } from "@/lib/uneb";
import { packSheets, type Cell } from "@/lib/uneb-pack";

const query = z.object({ year: z.uuid(), stream: z.uuid() });

const sheet = (name: string, rows: Cell[][]) => ({
  sheet: name,
  data: rows.map((r, i) => r.map((v) => (v == null ? null : { value: v, ...(typeof v === "number" ? { format: "0.0" } : {}), ...(i === 0 ? { fontWeight: "bold" as const } : {}) }))),
});

/** The UNEB pack of an S3 or S4 class as an Excel workbook (C-EDU-025, D-EDU-064). Same people as the page: anyone who can publish grades. */
export async function GET(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return new Response("Sign in first.", { status: 401 });
  if (!ctx.perms.has("grades.publish")) return new Response("Not allowed.", { status: 403 });
  const q = query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return new Response("Choose a year and a class.", { status: 400 });
  const year = await db.query.academicYears.findFirst({ where: and(eq(s.academicYears.id, q.data.year), eq(s.academicYears.schoolId, ctx.school.id)) });
  const stream = (await upperStreams(ctx.school.id, await streamsOf(ctx.school.id))).find((x) => x.id === q.data.stream);
  if (!year || !stream) return new Response("Not found.", { status: 404 });
  const capped = await exportCapRefusal(ctx, "uneb.export");
  if (capped) return capped;
  const pack = await unebPack(ctx.school.id, stream, year.id, ctx.school.settings.uneb);
  const tooMany = await recordCapRefusal(ctx, "uneb.export", pack.rows.length);
  if (tooMany) return new Response(tooMany, { status: 429 });
  const centre = (stream.campusId ? (await db.query.campuses.findFirst({ where: eq(s.campuses.id, stream.campusId) }))?.unebCentreNo : null) ?? ctx.school.unebCentreNo ?? null;
  const t = packSheets(pack.rows, pack.subjects, pack.terms, centre);
  const about: Cell[][] = [
    ["About this file"],
    [`${ctx.school.name}, ${stream.level} ${stream.name}, ${year.name}. Counted terms: ${pack.terms.join(" and ")}.`],
    ["Scores are each candidate's average topic (Activity of Integration) score from 0 to 3 in the counted terms, from published sheets only."],
    ["UNEB's own upload format isn't public, so this is EDUCOM's layout for typing or pasting into UNEB's capture software."],
    ["Candidates marked Complete: No are listed on the Gaps sheet with what is missing. UNEB doesn't grade a candidate with missing scores."],
  ];
  const buf = await writeExcelFile([sheet("CA scores", t.scores), sheet("Candidates", t.candidates), sheet("Gaps", t.gaps), sheet("About", about)]).toBuffer();
  await audit(ctx, "uneb.export", "stream", stream.id, { year: year.name, candidates: pack.rows.length, scope: (await gradableScope(ctx)) === null ? "school" : "department" });
  const name = `uneb-ca-${stream.level}-${stream.name}-${year.name}`.toLowerCase().replace(/[^a-z0-9-]+/g, "-");
  return new Response(new Uint8Array(buf), {
    headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${name}.xlsx"`, "cache-control": "no-store" },
  });
}
