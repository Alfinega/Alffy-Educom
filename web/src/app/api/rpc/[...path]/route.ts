import { EDUCOM_PROTO } from "@educom/brain/gen/educom-proto";
import { rpcHandlers } from "@/lib/rpc/router";

const PREFIX = "/api/rpc";

async function handle(req: Request) {
  const path = new URL(req.url).pathname.slice(PREFIX.length);
  if (req.method === "GET" && path === "/educom.proto")
    return new Response(EDUCOM_PROTO, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300", "access-control-allow-origin": "*" } });
  const h = rpcHandlers.get(path);
  if (!h) return Response.json({ code: "unimplemented", message: `No method at ${path}. See /docs/api.` }, { status: 404 });
  const res = await h(req);
  res.headers.set("cache-control", "no-store");
  return res;
}

export const GET = handle;
export const POST = handle;
