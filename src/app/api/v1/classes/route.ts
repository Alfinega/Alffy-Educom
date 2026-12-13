import { api } from "@/lib/api/http";
import { streamsOf, streamLabel } from "@/lib/queries";

/** GET /api/v1/classes — classes (level + stream), in school order. */
export const GET = api("school:read", async (_req, { ctx }) => ({
  data: (await streamsOf(ctx.school.id)).map((x) => ({ id: x.id, name: streamLabel(x), level: x.level, levelId: x.levelId, stream: x.name, stage: x.stage, capacity: x.capacity, graduating: x.isFinal })),
}));
