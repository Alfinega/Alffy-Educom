import { exchangeCode } from "@/lib/oauth/server";
import { json, options } from "@/lib/oauth/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The token endpoint (C-EDU-107): a single-use code plus its PKCE verifier becomes an EDUCOM API key for the person who approved. */
export async function POST(req: Request) {
  const type = req.headers.get("content-type") ?? "";
  let form: URLSearchParams;
  if (type.includes("application/json")) {
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    form = new URLSearchParams(Object.entries(b).map(([k, v]) => [k, String(v)]));
  } else form = new URLSearchParams(await req.text());
  try {
    const res = await exchangeCode(form);
    if ("error" in res) { const { status, ...body } = res; return json(body, status); }
    return json(res);
  } catch (e) {
    console.error(e);
    return json({ error: "server_error", error_description: "Something went wrong. It has been logged." }, 500);
  }
}
export const OPTIONS = options;
