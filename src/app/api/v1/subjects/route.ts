import { asc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { api } from "@/lib/api/http";

/** GET /api/v1/subjects */
export const GET = api("school:read", async (_req, { ctx }) => ({
  data: (await db.select().from(s.subjects).where(eq(s.subjects.schoolId, ctx.school.id)).orderBy(asc(s.subjects.name)))
    .map((x) => ({ id: x.id, name: x.name, code: x.code, department: x.department, category: x.category, stages: x.stages })),
}));
