import { openApiDocument } from "@/lib/api/openapi";

/** GET /api/v1/openapi.json — public, no key needed. Import it into Postman, Insomnia or a code generator. */
export function GET(req: Request) {
  const base = process.env.BETTER_AUTH_URL ?? new URL(req.url).origin;
  return Response.json(openApiDocument(base), { headers: { "access-control-allow-origin": "*", "cache-control": "public, max-age=300" } });
}
