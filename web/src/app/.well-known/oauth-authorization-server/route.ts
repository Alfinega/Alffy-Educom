import { metadata } from "@/lib/oauth/server";
import { json, options } from "@/lib/oauth/http";

export const dynamic = "force-dynamic";
/** OAuth authorisation server metadata (RFC 8414) for the MCP sign-in (C-EDU-107). */
export const GET = () => json(metadata());
export const OPTIONS = options;
