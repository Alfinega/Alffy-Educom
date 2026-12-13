import { api, list, page, uuidParam } from "@/lib/api/http";
import { listStudents } from "@/lib/api/students";

/** GET /api/v1/students?status=&classId=&q=&limit=&offset= */
export const GET = api("students:read", async (_req, { ctx, url }) => {
  const p = page(url);
  const q = url.searchParams;
  const { rows, total } = await listStudents(ctx, { status: q.get("status") ?? undefined, classId: uuidParam(q.get("classId"), "classId"), q: q.get("q")?.slice(0, 60) || undefined }, p);
  return list(rows, p, total);
});
