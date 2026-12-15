import { ZodError } from "zod";
import { handleDemoRequest } from "@/lib/demo-requests";
import { UserError } from "@/lib/errors";
import { fieldErrors } from "@/lib/validation";

/** The demo form as JSON or form data, for the apps and other pages. Same checks, emails and auto-reply as /contact. */
export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  let input: Record<string, unknown>;
  try {
    input = (req.headers.get("content-type") ?? "").includes("json") ? await req.json() : Object.fromEntries(await req.formData());
  } catch {
    return Response.json({ error: "Send JSON or form data." }, { status: 400 });
  }
  try {
    return Response.json({ ok: await handleDemoRequest(input ?? {}, ip) });
  } catch (e) {
    if (e instanceof ZodError) return Response.json({ error: "Please check the form.", fields: fieldErrors(e) }, { status: 400 });
    if (e instanceof UserError) return Response.json({ error: e.message }, { status: 429 });
    console.error(e);
    return Response.json({ error: "Something went wrong. It has been logged." }, { status: 500 });
  }
}
