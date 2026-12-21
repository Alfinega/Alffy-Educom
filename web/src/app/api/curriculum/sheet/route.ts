import { asc, eq } from "drizzle-orm";
import writeExcelFile from "write-excel-file/node";
import { db, schema as s } from "@/db";
import { getCtx } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { topicsWithOutcomes } from "@/lib/curriculum-data";
import { KIND_LABEL, exportRows, templateRows } from "@/lib/curriculum-sheet";

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * Excel download for the topics page. ?kind=template gives an empty sheet with two example rows;
 * otherwise it exports the school's topics (optionally one subject and/or class) so they can be edited and imported again.
 */
export async function GET(req: Request) {
  const ctx = await getCtx();
  if (!ctx || !(ctx.perms.has("settings.manage") || ctx.perms.has("grades.enter"))) return new Response("Forbidden", { status: 403 });
  const q = new URL(req.url).searchParams;
  const subjectId = UUID.test(q.get("subject") ?? "") ? q.get("subject")! : null;
  const levelId = UUID.test(q.get("level") ?? "") ? q.get("level")! : null;
  const [subjects, levels] = await Promise.all([
    db.select({ id: s.subjects.id, code: s.subjects.code, unebCode: s.subjects.unebCode }).from(s.subjects).where(eq(s.subjects.schoolId, ctx.school.id)),
    db.select({ id: s.levels.id, name: s.levels.name }).from(s.levels).where(eq(s.levels.schoolId, ctx.school.id)).orderBy(asc(s.levels.sortOrder)),
  ]);
  const code = new Map(subjects.map((x) => [x.id, x.unebCode || x.code]));
  const levelName = new Map(levels.map((l) => [l.id, l.name]));

  let rows: (string | number)[][];
  let name: string;
  if (q.get("kind") === "template") {
    rows = templateRows({ subjectCode: (subjectId && code.get(subjectId)) || "ENG", level: (levelId && levelName.get(levelId)) || levels[0]?.name || "S1" });
    name = "curriculum-topics-template.xlsx";
  } else {
    const topics = await topicsWithOutcomes(ctx.school.id, { subjectId, levelId });
    const levelOrder = new Map(levels.map((l, i) => [l.id, i]));
    topics.sort((a, b) => (code.get(a.subjectId) ?? "").localeCompare(code.get(b.subjectId) ?? "") || (levelOrder.get(a.levelId)! - levelOrder.get(b.levelId)!) || a.term - b.term || a.sortOrder - b.sortOrder);
    rows = exportRows(topics.map((t) => ({ ...t, subjectCode: code.get(t.subjectId) ?? "", level: levelName.get(t.levelId) ?? "" })));
    name = "curriculum-topics.xlsx";
    await audit(ctx, "curriculum.export", "school", ctx.school.id, { subjectId, levelId, topics: topics.length });
  }
  const help = [
    ["How to fill in the Topics sheet"],
    ["One row per learning outcome. Repeat the topic's subject, class, term, theme, topic, competency and periods on each of its rows."],
    ["Subject code: the school code or UNEB code shown on Curriculum and subjects (for example ENG or 112)."],
    ["Class: the class level's name, for example S1. Term: 1, 2 or 3."],
    ["Outcome type: any of " + Object.entries(KIND_LABEL).map(([k, v]) => `${k} (${v})`).join(", ") + ", separated by commas. Leave blank if not known."],
    ["Importing again adds new topics and outcomes and updates competency, theme and periods. It never deletes anything."],
  ];
  const buf = await writeExcelFile([
    { sheet: "Topics", data: rows.map((r, i) => r.map((v) => ({ value: v, fontWeight: i === 0 ? ("bold" as const) : undefined }))) },
    { sheet: "Help", data: help.map((r) => r.map((v) => ({ value: v }))) },
  ]).toBuffer();
  return new Response(new Uint8Array(buf), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${name}"` } });
}
