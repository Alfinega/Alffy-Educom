import { resourceMetadata } from "@/lib/oauth/server";
import { json, options } from "@/lib/oauth/http";

export const dynamic = "force-dynamic";
/** Protected resource metadata (RFC 9728) for the MCP server (C-EDU-107). */
export const GET = () => json(resourceMetadata());
export const OPTIONS = options;
