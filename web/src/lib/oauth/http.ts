/* Shared response helpers for the OAuth endpoints (C-EDU-107). Discovery, registration and tokens are called from Claude's servers and browsers. */
export const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "content-type, authorization, mcp-protocol-version", "Access-Control-Max-Age": "86400" };
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { ...CORS, "Cache-Control": "no-store" } });
export const options = () => new Response(null, { status: 204, headers: CORS });
export const RESUME_COOKIE = "educom_oauth_resume";
