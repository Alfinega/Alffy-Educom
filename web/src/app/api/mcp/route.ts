import { handleMcp, mcpGet, mcpOptions } from "@/lib/mcp/server";

// MCP server for AI agents (C-EDU-106). See src/lib/mcp.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const POST = handleMcp;
export const GET = mcpGet;
export const DELETE = mcpGet;
export const OPTIONS = mcpOptions;
