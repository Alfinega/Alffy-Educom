import { resourceMetadata } from "@/lib/oauth/server";
import { json, options } from "@/lib/oauth/http";

export const dynamic = "force-dynamic";
/** The same metadata at /.well-known/oauth-protected-resource/api/mcp, where some clients look first. */
export const GET = () => json(resourceMetadata());
export const OPTIONS = options;
