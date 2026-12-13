import "server-only";
import { createConnectRouter } from "@connectrpc/connect";
import { createFetchHandler } from "@connectrpc/connect/protocol";
import { keyInterceptor } from "./auth";
import { routes } from "./services";

// Connect and gRPC-Web over HTTP/1.1 and HTTP/2. Plain gRPC needs HTTP trailers, which the platform doesn't pass through.
const router = createConnectRouter({ grpc: false, jsonOptions: { alwaysEmitImplicit: true }, interceptors: [keyInterceptor], readMaxBytes: 1_000_000 });
routes(router);

/** One fetch handler per method, keyed by "/educom.v1.Service/Method". The REST API calls these too, so both share one implementation. */
export const rpcHandlers = new Map(router.handlers.map((h) => [h.requestPath, createFetchHandler(h)]));
