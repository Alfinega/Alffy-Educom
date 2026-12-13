import { openApi } from "@/lib/rest/openapi";

export function GET() {
  return Response.json(openApi(), { headers: { "cache-control": "public, max-age=300", "access-control-allow-origin": "*" } });
}
