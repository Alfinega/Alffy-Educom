// GET /api/meta — form dropdown data for the caller's institution:
// campuses, academic years, levels, classes (+ curricula, platform-wide).
// GET /api/guardians — guardian directory. POST /api/guardians — add one.
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { guard, scopeInstitution } from "@/lib/api-guard";

export async function GET(req: Request) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  const url = new URL(req.url);
  const { institutionId, error } = scopeInstitution(g.session.user, url);
  if (error) return error;
  if (!institutionId) {
    const curricula = await db.curriculum.findMany({
      orderBy: { code: "asc" },
    });
    return NextResponse.json({
      campuses: [],
      academicYears: [],
      levels: [],
      classes: [],
      curricula,
    });
  }
  const [campuses, academicYears, levels, classes, curricula] =
    await Promise.all([
      db.campus.findMany({
        where: { institutionId },
        orderBy: { name: "asc" },
      }),
      db.academicYear.findMany({
        where: { institutionId },
        orderBy: { startsAt: "desc" },
      }),
      db.schoolLevel.findMany({
        where: { institutionId },
        orderBy: { order: "asc" },
      }),
      db.schoolClass.findMany({
        where: { institutionId },
        orderBy: { name: "asc" },
        take: 500,
      }),
      db.curriculum.findMany({ orderBy: { code: "asc" } }),
    ]);
  return NextResponse.json({
    campuses,
    academicYears,
    levels,
    classes,
    curricula,
  });
}
