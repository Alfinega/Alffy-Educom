import { cors } from "@/lib/app-api";
import { manifestKey, readJson, runtimeVersion, type WebManifest } from "@/lib/app-updates";

export const dynamic = "force-dynamic";

/** The newest app update for the desktop app's runtime version. The app's loader runs these scripts. */
export async function GET(req: Request) {
  const runtime = runtimeVersion.safeParse(new URL(req.url).searchParams.get("runtime")).data;
  const m = runtime ? await readJson<WebManifest>(manifestKey("web", runtime)) : null;
  return cors(req, Response.json(m ?? { id: null }));
}

export async function OPTIONS(req: Request) {
  return cors(req, new Response(null, { status: 204 }));
}
