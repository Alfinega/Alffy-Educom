import { api } from "@/lib/api/http";
import { currentTerm } from "@/lib/queries";

/** GET /api/v1/school — the school this key acts in, and its current term. */
export const GET = api("school:read", async (_req, { ctx }) => {
  const sc = ctx.school;
  const term = await currentTerm(sc.id);
  return {
    data: {
      id: sc.id, name: sc.name, code: sc.code, country: sc.country, currency: sc.currency, motto: sc.motto,
      address: sc.address, phone: sc.phone, email: sc.email,
      currentTerm: term ? { id: term.id, name: term.name, number: term.number, year: term.year, startsOn: term.startsOn, endsOn: term.endsOn } : null,
    },
  };
});
