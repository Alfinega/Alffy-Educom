import type { Instrumentation } from "next";
import { logError, safePath } from "@/lib/error-log";

/** Every server error, with the digest that error screens show as "Reference", so a report can be matched to its log line. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const e = err as { name?: string; message?: string; digest?: string };
  logError("server_error", {
    digest: e?.digest,
    name: e?.name,
    // Drizzle adds the query parameters after "params:"; those can be personal data, so they stay out of the log.
    message: e?.message?.split(/\nparams:/)[0],
    method: request.method,
    path: safePath(request.path),
    route: context.routePath,
    routeType: context.routeType,
    source: "renderSource" in context ? context.renderSource : undefined,
  });
};
