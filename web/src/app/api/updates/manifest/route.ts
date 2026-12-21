import { manifestKey, readJson, runtimeVersion, type ExpoManifest } from "@/lib/app-updates";
import { z } from "zod";

export const dynamic = "force-dynamic";

/**
 * Expo Updates protocol v1 endpoint for the Android app (expo-updates checks it on launch).
 * Answers the newest published update for the app's runtime version, or 204 when there is none.
 */
export async function GET(req: Request) {
  const h = req.headers;
  const url = new URL(req.url);
  const platform = z.literal("android").safeParse(h.get("expo-platform") ?? url.searchParams.get("platform")).data;
  const runtime = runtimeVersion.safeParse(h.get("expo-runtime-version") ?? url.searchParams.get("runtime-version")).data;
  const common = { "expo-protocol-version": "1", "expo-sfv-version": "0", "cache-control": "private, max-age=0" };
  if (platform !== "android") return Response.json({ error: "Only Android gets updates here." }, { status: 400, headers: common });
  if (!runtime) return Response.json({ error: "Missing or bad expo-runtime-version." }, { status: 400, headers: common });
  const manifest = await readJson<ExpoManifest>(manifestKey("android", runtime));
  if (!manifest) return new Response(null, { status: 204, headers: common });
  const accept = h.get("accept") ?? "";
  const type = accept.includes("application/expo+json") ? "application/expo+json" : "application/json";
  return new Response(JSON.stringify(manifest), { headers: { ...common, "content-type": type } });
}
