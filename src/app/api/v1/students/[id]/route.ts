import { ApiError, api, uuidParam } from "@/lib/api/http";
import { listStudents } from "@/lib/api/students";

/** GET /api/v1/students/{id} */
export const GET = api<{ id: string }>("students:read", async (_req, { ctx, params }) => {
  const id = uuidParam(params.id, "id")!;
  const { rows } = await listStudents(ctx, { ids: [id] }, { limit: 1, offset: 0 });
  if (!rows[0]) throw new ApiError(404, "not_found", "No student with that id that this key can see.");
  return { data: rows[0] };
});
