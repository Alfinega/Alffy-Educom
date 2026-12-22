import writeExcelFile from "write-excel-file/node";
import { getCtx } from "@/lib/auth";
import { parseCsv } from "@/lib/csv";
import { APPLICATION_TEMPLATE, STAFF_TEMPLATE, STUDENT_TEMPLATE } from "@/lib/importer";

/** Bulk import templates as Excel workbooks (C-EDU-035): the header row and one example row, all as text. */
const TEMPLATES = { students: STUDENT_TEMPLATE, staff: STAFF_TEMPLATE, applications: APPLICATION_TEMPLATE } as const;

export async function GET(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return new Response("Sign in first.", { status: 401 });
  if (!ctx.perms.has("import.run")) return new Response("Not allowed.", { status: 403 });
  const kind = new URL(req.url).searchParams.get("kind") as keyof typeof TEMPLATES;
  const csv = TEMPLATES[kind];
  if (!csv) return new Response("Unknown template.", { status: 404 });
  const rows = parseCsv(csv);
  const data = rows.map((r, i) => r.map((v) => ({ value: v, type: String, ...(i === 0 ? { fontWeight: "bold" as const } : {}) })));
  const buf = await writeExcelFile([{ sheet: "Import", data }]).toBuffer();
  return new Response(new Uint8Array(buf), {
    headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="educom-${kind}-template.xlsx"`, "cache-control": "no-store" },
  });
}
