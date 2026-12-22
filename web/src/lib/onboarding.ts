import "server-only";
import { countryOf, currencyOf } from "./currency";
import { eq, like } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { audit } from "./audit";
import { startTrial } from "./billing";
import { tempPassword } from "./authority";
import { createUserWithPassword } from "./credentials";
import { UserError } from "./errors";
import { catalogueMatch, defaultCurriculum } from "./curriculum";
import { defaultSettings } from "./grading";
import { levelPlan, schoolCode, STARTER_DEPARTMENTS, subjectPlan, termPlan, type Stage } from "./onboarding-plan";

export type NewSchool = {
  name: string; code?: string | null; country?: string; district?: string | null; address?: string | null; phone?: string | null; email?: string | null;
  stages: Stage[]; yearName: string; yearStarts: string; yearEnds: string;
  adminName: string; adminEmail: string; adminPhone?: string | null;
};

type Actor = { user: { id: string }; school: { id: string } | null; impersonation?: { id: string; by: { id: string } } | null };

/**
 * Sets up a new school (Ugandan academic set-up; its own country's currency, C-EDU-080) in one transaction: the school, its main campus, the levels and one stream ("A") for
 * each stage it offers, an active year with three terms, starter departments and subjects, and its first Institution
 * Admin. A new admin account gets a temporary password they must change at first sign-in; an existing EDUCOM account
 * is linked instead and keeps its password.
 */
export async function createSchool(actor: Actor, v: NewSchool) {
  if (!v.stages.length) throw new UserError("Pick at least one stage the school teaches.");
  const levels = levelPlan(v.stages);
  const terms = termPlan(v.yearStarts, v.yearEnds);
  return db.transaction(async (tx) => {
    let code = v.code?.trim().toUpperCase() || "";
    if (code) {
      if (await tx.query.schools.findFirst({ where: eq(s.schools.code, code) })) throw new UserError("Another school already uses that code.");
    } else {
      const initials = schoolCode(v.name, []).split("-")[0];
      const taken = (await tx.select({ code: s.schools.code }).from(s.schools).where(like(s.schools.code, `${initials}-%`))).map((r) => r.code);
      code = schoolCode(v.name, taken);
    }
    const [school] = await tx.insert(s.schools).values({
      name: v.name.trim(), code, country: countryOf(v.country ?? "UG")?.code ?? "UG", currency: currencyOf(v.country ?? "UG"), address: v.address ?? null, phone: v.phone ?? null, email: v.email ?? null,
      settings: defaultSettings,
    }).returning();
    const [campus] = await tx.insert(s.campuses).values({ schoolId: school.id, name: "Main campus", code: "MAIN", district: v.district ?? null, address: v.address ?? null, phone: v.phone ?? null, isMain: true }).returning();
    const levelRows = await tx.insert(s.levels).values(levels.map((l) => ({ schoolId: school.id, ...l, curriculum: defaultCurriculum(l.stage) }))).returning();
    await tx.insert(s.streams).values(levelRows.map((l) => ({ schoolId: school.id, levelId: l.id, campusId: campus.id, name: "A", capacity: 50 })));
    const [year] = await tx.insert(s.academicYears).values({ schoolId: school.id, name: v.yearName.trim(), startsOn: v.yearStarts, endsOn: v.yearEnds, isActive: true }).returning();
    await tx.insert(s.terms).values(terms.map((t) => ({ schoolId: school.id, yearId: year.id, ...t })));
    await tx.insert(s.departments).values(STARTER_DEPARTMENTS.map((d) => ({ schoolId: school.id, ...d })));
    const subjects = subjectPlan(v.stages);
    if (subjects.length) await tx.insert(s.subjects).values(subjects.map((x) => {
      // O-Level subjects that are on the NCDC list start with their compulsory and elective-group fields.
      const c = x.stages.includes("lower_secondary") ? catalogueMatch(x.name) : null;
      return { schoolId: school.id, ...x, weight: "1", ...(c ? { lscCompulsoryLower: c.lower, lscCompulsoryUpper: c.upper, lscElectiveGroup: c.upper ? null : c.group } : {}) };
    }));

    const email = v.adminEmail.trim().toLowerCase();
    let admin = await tx.query.users.findFirst({ where: eq(s.users.email, email) });
    let temp: string | null = null;
    if (!admin) {
      temp = tempPassword();
      admin = await createUserWithPassword({ email, name: v.adminName.trim(), phone: v.adminPhone ?? null }, temp, tx);
    }
    await tx.insert(s.memberships).values({ userId: admin.id, schoolId: school.id, role: "institution_admin", department: "Administration" });
    const trial = await startTrial(actor, school.id, tx);
    await audit({ ...actor, school: { id: school.id } }, "school.onboard", "school", school.id, { name: school.name, code, stages: v.stages, admin: email, newAccount: !!temp }, tx);
    return { school, admin, temp, levels: levelRows.length, subjects: subjects.length, trialEndsOn: trial.trialEndsOn ?? null };
  });
}
