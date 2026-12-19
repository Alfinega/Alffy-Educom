import { timingSafeEqual } from "node:crypto";
import { runDailyJobs } from "@/lib/jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Vercel Cron calls this once a day (web/vercel.json) with "Authorization: Bearer $CRON_SECRET". Nothing runs without the secret. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization") ?? "";
  const want = `Bearer ${secret}`;
  if (!secret || got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const results = await runDailyJobs();
  return Response.json({ ok: results.every((r) => r.ok), results }, { status: results.every((r) => r.ok) ? 200 : 207 });
}
