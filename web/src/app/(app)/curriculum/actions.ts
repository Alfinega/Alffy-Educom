"use server";
import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { Forbidden, requirePerm, type Ctx } from "@/lib/auth";
import { campusLimit } from "@/lib/campus-rules";
import { cataloguePlan, cleanIdentifier, curriculumChoices, type Curriculum } from "@/lib/curriculum";
import { UserError } from "@/lib/errors";
import type { FormState } from "@/components/action-form";
import { flag, optionalId, readField, text } from "@/lib/form";

/** The curriculum, subject list and centre numbers are school-wide: an admin tied to one campus can't change them. */
async function schoolWideAdmin(): Promise<Ctx> {
  const ctx = await requirePerm("settings.manage");
  if (campusLimit(ctx.memberships, ctx.user.systemRole) !== null) throw new Forbidden("Only a school-wide admin can change the curriculum and subjects.");
  return ctx;
}

const done = () => { revalidatePath("/curriculum"); revalidatePath("/reports"); };
const ident = (raw: unknown, what: string) => { try { return cleanIdentifier(raw, what); } catch (e) { throw new UserError((e as Error).message); } };

export async function setLevelCurriculum(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await schoolWideAdmin();
    const levelId = z.uuid().parse(fd.get("levelId"));
    const curriculum = z.enum(["marks", "lsc"]).parse(fd.get("curriculum")) as Curriculum;
    const level = await db.query.levels.findFirst({ where: and(eq(s.levels.id, levelId), eq(s.levels.schoolId, ctx.school.id)) });
    if (!level) throw new UserError("Class level not found.");
    if (!curriculumChoices(level.stage).includes(curriculum)) throw new UserError(`${level.name} can only follow the marks-based model for now.`);
    if (level.curriculum === curriculum) return `${level.name} already follows that.`;
    await db.update(s.levels).set({ curriculum }).where(eq(s.levels.id, levelId));
    await audit(ctx, "curriculum.level", "level", levelId, { level: level.name, from: level.curriculum, to: curriculum });
    done();
    return `${level.name} saved.`;
  });
}

/** Every O-Level class level (S1 to S4) onto the Lower Secondary Curriculum in one go. */
export async function useLscForOLevel(): Promise<FormState> {
  return attempt(async () => {
    const ctx = await schoolWideAdmin();
    const rows = await db.update(s.levels).set({ curriculum: "lsc" })
      .where(and(eq(s.levels.schoolId, ctx.school.id), eq(s.levels.stage, "lower_secondary"), ne(s.levels.curriculum, "lsc"))).returning({ name: s.levels.name });
    if (!rows.length) return "Every O-Level class already follows the Lower Secondary Curriculum.";
    await audit(ctx, "curriculum.olevel", "school", ctx.school.id, { levels: rows.map((r) => r.name) });
    done();
    return `${rows.map((r) => r.name).join(", ")} now follow the Lower Secondary Curriculum.`;
  });
}

/** Adds the NCDC lower secondary subjects the school doesn't have and marks the ones it has. Nothing is removed. */
export async function addLscCatalogue(): Promise<FormState> {
  return attempt(async () => {
    const ctx = await schoolWideAdmin();
    const res = await db.transaction(async (tx) => {
      const existing = await tx.select({ id: s.subjects.id, name: s.subjects.name, code: s.subjects.code, stages: s.subjects.stages }).from(s.subjects).where(eq(s.subjects.schoolId, ctx.school.id));
      const plan = cataloguePlan(existing);
      for (const u of plan.update) {
        await tx.update(s.subjects).set({ stages: u.stages as (typeof s.subjects.$inferInsert)["stages"], lscCompulsoryLower: u.lscCompulsoryLower, lscCompulsoryUpper: u.lscCompulsoryUpper, lscElectiveGroup: u.lscElectiveGroup })
          .where(eq(s.subjects.id, u.id));
      }
      if (plan.insert.length) {
        await tx.insert(s.departments).values([...new Set(plan.insert.map((x) => x.department))].map((name) => ({ schoolId: ctx.school.id, name, kind: "academic" as const }))).onConflictDoNothing();
        await tx.insert(s.subjects).values(plan.insert.map((x) => ({ schoolId: ctx.school.id, ...x, stages: x.stages as (typeof s.subjects.$inferInsert)["stages"], weight: "1" })));
      }
      await audit(ctx, "curriculum.catalogue", "school", ctx.school.id, { updated: plan.update.length, added: plan.insert.map((x) => x.name) }, tx);
      return plan;
    });
    done();
    return `Marked ${res.update.length} existing subjects and added ${res.insert.length} from the NCDC list.`;
  });
}

const STAGE_KEYS = ["nursery", "primary", "lower_secondary", "upper_secondary"] as const;
const subjectSchema = z.object({
  name: z.string().trim().min(2, "Give the subject a name").max(80),
  code: z.string().trim().min(1, "Give the subject a code").max(12).transform((v) => v.toUpperCase()),
  department: z.string().trim().min(2, "Give a department").max(60),
  category: z.enum(["core", "elective", "extra"]),
  lscElectiveGroup: z.enum(["", "practical", "language", "religious"]).optional().transform((v) => v || null),
});

/** Adds a subject (no id) or saves one. A new department name becomes a department record. */
export async function saveSubject(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await schoolWideAdmin();
    const id = readField(fd, "id", optionalId) ?? null;
    const v = subjectSchema.parse(Object.fromEntries(fd));
    const unebCode = ident(readField(fd, "unebCode", text(60)), "UNEB code");
    const lower = readField(fd, "lscCompulsoryLower", flag);
    const upper = readField(fd, "lscCompulsoryUpper", flag);
    const stages = STAGE_KEYS.filter((k) => readField(fd, `stage_${k}`, flag));
    const fields = {
      name: v.name, code: v.code, department: v.department, category: v.category, unebCode, stages,
      lscCompulsoryLower: lower, lscCompulsoryUpper: upper, lscElectiveGroup: upper ? null : v.lscElectiveGroup,
    };
    const dup = await db.query.subjects.findFirst({ where: and(eq(s.subjects.schoolId, ctx.school.id), eq(s.subjects.code, v.code), ...(id ? [ne(s.subjects.id, id)] : [])) });
    if (dup) throw new UserError(`${dup.name} already uses the code ${v.code}.`);
    const saved = await db.transaction(async (tx) => {
      await tx.insert(s.departments).values({ schoolId: ctx.school.id, name: v.department, kind: "academic" }).onConflictDoNothing();
      if (id) {
        const [row] = await tx.update(s.subjects).set(fields).where(and(eq(s.subjects.id, id), eq(s.subjects.schoolId, ctx.school.id))).returning();
        if (!row) throw new UserError("Subject not found.");
        await audit(ctx, "subject.update", "subject", id, fields, tx);
        return row;
      }
      const [row] = await tx.insert(s.subjects).values({ schoolId: ctx.school.id, ...fields, weight: "1" }).returning();
      await audit(ctx, "subject.add", "subject", row.id, fields, tx);
      return row;
    });
    done();
    return id ? `Saved ${saved.name}.` : `Added ${saved.name}.`;
  });
}

/** The school's UNEB centre number, and a campus's own where it is a separate centre. */
export async function saveCentreNumbers(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await schoolWideAdmin();
    const school = ident(readField(fd, "school", text(60)), "Centre number");
    const campuses = await db.select({ id: s.campuses.id, name: s.campuses.name, unebCentreNo: s.campuses.unebCentreNo }).from(s.campuses).where(eq(s.campuses.schoolId, ctx.school.id));
    const perCampus = campuses.filter((c) => fd.has(`campus_${c.id}`)).map((c) => ({ ...c, next: ident(readField(fd, `campus_${c.id}`, text(60)), `${c.name} centre number`) }));
    await db.transaction(async (tx) => {
      await tx.update(s.schools).set({ unebCentreNo: school }).where(eq(s.schools.id, ctx.school.id));
      for (const c of perCampus) await tx.update(s.campuses).set({ unebCentreNo: c.next }).where(eq(s.campuses.id, c.id));
      await audit(ctx, "curriculum.centre", "school", ctx.school.id, { school, campuses: Object.fromEntries(perCampus.map((c) => [c.name, c.next])) }, tx);
    });
    done();
    return "Centre numbers saved.";
  });
}
