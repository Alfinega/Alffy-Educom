import { createConnectRouter } from "@connectrpc/connect";
import { createFetchHandler } from "@connectrpc/connect/protocol";
import { EDUCOM_PROTO } from "@educom/brain/gen/educom-proto";
import { keyInterceptor } from "@/lib/rpc/auth";
import { routes } from "@/lib/rpc/services";

const PREFIX = "/api/rpc";

// Connect and gRPC-Web over HTTP/1.1 and HTTP/2. Plain gRPC needs HTTP trailers, which the platform doesn't pass through.
const router = createConnectRouter({ grpc: false, jsonOptions: { alwaysEmitImplicit: true }, interceptors: [keyInterceptor], readMaxBytes: 1_000_000 });
routes(router);
const handlers = new Map(router.handlers.map((h) => [h.requestPath, createFetchHandler(h)]));

async function handle(req: Request) {
  const path = new URL(req.url).pathname.slice(PREFIX.length);
  if (req.method === "GET" && path === "/educom.proto")
    return new Response(EDUCOM_PROTO, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300", "access-control-allow-origin": "*" } });
  const h = handlers.get(path);
  if (!h) return Response.json({ code: "unimplemented", message: `No method at ${path}. See /docs/api.` }, { status: 404 });
  const res = await h(req);
  res.headers.set("cache-control", "no-store");
  return res;
}

export const GET = handle;
export const POST = handle;
