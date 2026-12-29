import "server-only";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db, schema as s, type Tx } from "@/db";
import type { GradeBand, LevelScale, SchoolSettings } from "@/db/schema";
import type { Ctx } from "./auth";
import { Forbidden } from "./auth";
import { audit } from "./audit";
import { UserError } from "./errors";
import { usesMarks } from "./curriculum";
import { gradeFor } from "./grading";
import { checkScale, gradingFor, levelsChanged, MAX_SCALES, withScale } from "./grade-scales";
import { levelsOf } from "./queries";

/* Saving grade scales by class level (C-EDU-120), shared by the settings page and the API. Marks never change. The letter
   grade kept beside each mark is worked out again for the class levels a change touches, so the portal, the exports and the
   API show the same grade as the report card, which always works it out from the mark. */

function assertManage(ctx: Ctx) { if (!ctx.perms.has("settings.manage")) throw new Forbidden("Only the school's admins change grade scales."); }

export async function scalesView(ctx: Ctx) {
  const levels = await levelsOf(ctx.school.id);
  return {
    own: { passMark: ctx.school.settings.grading.passMark, scale: ctx.school.settings.grading.scale },
    scales: ctx.school.settings.grading.scales ?? [],
    levels: levels.map((l) => ({ id: l.id, name: l.name, marks: usesMarks(l.curriculum) })),
  };
}

async function change(ctx: Ctx, action: string, scaleId: string, edit: (list: LevelScale[]) => LevelScale[]): Promise<number> {
  return db.transaction(async (tx) => {
    const [row] = await tx.select({ settings: s.schools.settings }).from(s.schools).where(eq(s.schools.id, ctx.school.id)).for("update");
    const before = row.settings.grading;
    const scales = edit(before.scales ?? []);
    const after: SchoolSettings["grading"] = { ...before, scales };
    await tx.update(s.schools).set({ settings: sql`jsonb_set(${s.schools.settings}, '{grading,scales}', ${JSON.stringify(scales)}::jsonb)` }).where(eq(s.schools.id, ctx.school.id));
    const levels = levelsChanged(before, after, (await levelsOf(ctx.school.id)).map((l) => l.id));
    const regraded = await regrade(tx, ctx.school.id, after, levels);
    await audit(ctx, action, "grade_scale", scaleId, { before: before.scales ?? [], after: scales, regraded }, tx);
    return regraded;
  });
}

/** Works out the kept letter grades again for some class levels. Returns how many changed. */
async function regrade(tx: Tx, schoolId: string, grading: SchoolSettings["grading"], levelIds: string[]) {
  if (!levelIds.length) return 0;
  const rows = await tx.select({ id: s.assessments.id, total: s.assessments.total, grade: s.assessments.grade, levelId: s.streams.levelId }).from(s.assessments)
    .innerJoin(s.streams, eq(s.streams.id, s.assessments.streamId))
    .where(and(eq(s.assessments.schoolId, schoolId), inArray(s.streams.levelId, levelIds), isNotNull(s.assessments.total)));
  const to = new Map<string, string[]>();
  for (const r of rows) {
    const g = gradeFor(Number(r.total), gradingFor(grading, r.levelId).scale)?.grade;
    if (g && g !== r.grade) to.set(g, [...(to.get(g) ?? []), r.id]);
  }
  let n = 0;
  for (const [grade, ids] of to) for (let i = 0; i < ids.length; i += 1000) {
    await tx.update(s.assessments).set({ grade }).where(inArray(s.assessments.id, ids.slice(i, i + 1000)));
    n += Math.min(1000, ids.length - i);
  }
  return n;
}

export async function saveScale(ctx: Ctx, v: { id?: string | null; name: string; passMark: number; bands: GradeBand[]; levelIds: string[] }) {
  assertManage(ctx);
  const c = checkScale(v);
  if ("error" in c) throw new UserError(c.error);
  const name = v.name.trim(), list = ctx.school.settings.grading.scales ?? [];
  if (v.id && !list.some((x) => x.id === v.id)) throw new UserError("That grade scale isn't there any more. Reload the page.");
  if (!v.id && list.length >= MAX_SCALES) throw new UserError("A school can have up to 12 grade scales.");
  if (list.some((x) => x.id !== v.id && x.name.toLowerCase() === name.toLowerCase())) throw new UserError("Another scale already has that name.");
  const levels = new Map((await levelsOf(ctx.school.id)).map((l) => [l.id, l]));
  const levelIds = [...new Set(v.levelIds)];
  for (const id of levelIds) {
    const l = levels.get(id);
    if (!l) throw new UserError("One of the classes isn't in this school.");
    if (!usesMarks(l.curriculum)) throw new UserError(`${l.name} follows the Lower Secondary Curriculum, which has no A to F grades.`);
  }
  const id = v.id || crypto.randomUUID();
  const next: LevelScale = { id, name, passMark: v.passMark, scale: c.scale, levelIds };
  const regraded = await change(ctx, v.id ? "grade_scale.update" : "grade_scale.add", id, (l) => withScale(l, next));
  return { id, regraded };
}

/** Takes a scale away. Its classes go back to the school's own scale. */
export async function deleteScale(ctx: Ctx, id: string) {
  assertManage(ctx);
  if (!(ctx.school.settings.grading.scales ?? []).some((x) => x.id === id)) throw new UserError("That grade scale isn't there any more. Reload the page.");
  return { regraded: await change(ctx, "grade_scale.delete", id, (l) => l.filter((x) => x.id !== id)) };
}
