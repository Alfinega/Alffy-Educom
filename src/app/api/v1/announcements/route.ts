import { and, count, desc, eq, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { ApiError, api, jsonBody, list, page } from "@/lib/api/http";
import { moderate } from "@/lib/moderation";

const AUDIENCES = ["all", "staff", "parents", "students", "stream"] as const;

/** GET /api/v1/announcements?audience=&limit=&offset= — newest first. */
export const GET = api("announcements:read", async (_req, { ctx, url }) => {
  const q = url.searchParams, p = page(url);
  const where: SQL[] = [eq(s.announcements.schoolId, ctx.school.id)];
  const aud = q.get("audience");
  if (aud && (AUDIENCES as readonly string[]).includes(aud)) where.push(eq(s.announcements.audience, aud));
  const [rows, [{ n }]] = await Promise.all([
    db.select().from(s.announcements).where(and(...where)).orderBy(desc(s.announcements.createdAt)).limit(p.limit).offset(p.offset),
    db.select({ n: count() }).from(s.announcements).where(and(...where)),
  ]);
  return list(rows.map((a) => ({ id: a.id, title: a.title, body: a.body, audience: a.audience, classId: a.streamId, channels: a.channels, createdAt: a.createdAt })), p, n);
});

const body = z.object({
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(2000),
  audience: z.enum(AUDIENCES),
  classId: z.uuid().optional(),
}).refine((v) => v.audience !== "stream" || !!v.classId, { path: ["classId"], message: "classId is required when audience is 'stream'" });

/** POST /api/v1/announcements — posts in the EDUCOM app. SMS and email (which cost credits) stay in the app for now. */
export const POST = api("announcements:write", async (req, { ctx }) => {
  const v = body.parse(await jsonBody(req));
  if (v.classId && !(await db.query.streams.findFirst({ where: and(eq(s.streams.id, v.classId), eq(s.streams.schoolId, ctx.school.id)) })))
    throw new ApiError(422, "invalid_request", "classId is not a class in this school.");
  // Same content filter as the screen.
  const title = await moderate(ctx, "announcement", v.title), text = await moderate(ctx, "announcement", v.body);
  const [a] = await db.insert(s.announcements).values({ schoolId: ctx.school.id, title, body: text, audience: v.audience, streamId: v.classId ?? null, channels: ["app"], createdBy: ctx.user.id }).returning();
  return { data: { id: a.id, title: a.title, body: a.body, audience: a.audience, classId: a.streamId, channels: a.channels, createdAt: a.createdAt } };
});
