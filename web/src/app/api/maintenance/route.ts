import { maintenanceMessage, maintenanceOn, maintenanceUntil } from "@/lib/maintenance";

export const dynamic = "force-dynamic";

/** Every API call lands here while maintenance mode is on (next.config.ts). Same error shape as the REST API. */
function reply() {
  if (!maintenanceOn()) return Response.json({ error: { code: "not_found", message: "Not found." } }, { status: 404 });
  const until = maintenanceUntil();
  const message = maintenanceMessage() ?? `EDUCOM is down for maintenance${until ? ` until ${until}` : ""}. Try again soon.`;
  return Response.json({ error: { code: "unavailable", message } }, { status: 503, headers: { "retry-after": "600", "cache-control": "no-store" } });
}
export { reply as GET, reply as POST, reply as PUT, reply as PATCH, reply as DELETE };
