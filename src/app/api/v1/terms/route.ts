import { api } from "@/lib/api/http";
import { termsOf } from "@/lib/queries";

/** GET /api/v1/terms — every term, newest first. */
export const GET = api("school:read", async (_req, { ctx }) => ({
  data: (await termsOf(ctx.school.id)).map((t) => ({ id: t.id, name: t.name, number: t.number, yearId: t.yearId, year: t.year, activeYear: t.isActive, startsOn: t.startsOn, endsOn: t.endsOn })),
}));
