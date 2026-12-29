import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { and, asc, desc, eq, gte, sql } from "drizzle-orm";
import { refusesAbroad } from "./consent-rules";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { Forbidden } from "./auth";
import { audit } from "./audit";
import { UserError } from "./errors";
import { moderate } from "./moderation";
import { screen } from "./content-filter";
import { minorIds } from "./people";
import { sealFor, unsealFor } from "./totp";
import { assertFeature } from "./safety";
import {
  AI_MODES, DEFAULT_MODEL, HISTORY_MAX, WRITING_TASKS, aiRefusal, cleanSchoolAi, inputRefusal, systemPrompt, titleFrom, writingPrompt,
  type AiAudience, type AiMode, type AiPlatform, type AiSchoolSettings, type WritingTask,
} from "./ai-rules";

/* AI workspace (C-EDU-091), shared by the screens and the API. Built switched off: it runs only when
   1) EDUCOM has a Claude API key (ANTHROPIC_API_KEY), 2) a System Master switches it on, and 3) the school turns it on for staff,
   students or parents. Text is screened before it goes out and the reply is screened before it is shown; conversations are sealed at rest. */

const SEAL = "ai";
export const aiConfigured = () => !!process.env.ANTHROPIC_API_KEY;

export async function aiPlatform(): Promise<AiPlatform> {
  const [row] = await db.select({ value: s.platformSettings.value }).from(s.platformSettings).where(eq(s.platformSettings.key, "ai"));
  const v = (row?.value ?? {}) as Partial<AiPlatform>;
  return { enabled: !!v.enabled, model: typeof v.model === "string" && /^[a-z0-9.-]{3,60}$/.test(v.model) ? v.model : undefined };
}
export async function setAiPlatform(ctx: Ctx, v: AiPlatform) {
  if (ctx.user.systemRole !== "system_master") throw new Forbidden("Only a System Master switches the AI workspace on or off for EDUCOM.");
  const value = { enabled: !!v.enabled, model: v.model?.trim() || undefined };
  if (value.model && !/^[a-z0-9.-]{3,60}$/.test(value.model)) throw new UserError("That model name doesn't look right.");
  await db.insert(s.platformSettings).values({ key: "ai", value, updatedBy: ctx.user.id })
    .onConflictDoUpdate({ target: s.platformSettings.key, set: { value, updatedBy: ctx.user.id, updatedAt: new Date() } });
  await audit({ user: ctx.user, school: null }, "platform.ai.update", "platform_settings", "ai", value);
}

export const schoolAi = (ctx: Ctx): AiSchoolSettings => cleanSchoolAi(ctx.school.settings.ai);
export async function setSchoolAi(ctx: Ctx, v: Partial<AiSchoolSettings>) {
  if (!ctx.perms.has("settings.manage")) throw new Forbidden("Only school admins change who can use the AI workspace.");
  const ai = cleanSchoolAi(v);
  await db.update(s.schools).set({ settings: { ...ctx.school.settings, ai } }).where(eq(s.schools.id, ctx.school.id));
  await audit(ctx, "school.ai.update", "school", ctx.school.id, ai);
  return ai;
}

function audienceOf(ctx: Ctx): AiAudience | null {
  if (ctx.roles.has("institution_admin") || ctx.roles.has("hod") || ctx.roles.has("staff")) return "staff";
  if (ctx.roles.has("student")) return "student";
  if (ctx.roles.has("parent")) return "parent";
  return null;
}

/** Questions asked in the last 24 hours, counted from the audit log so deleting a conversation doesn't reset it. */
async function usedToday(ctx: Ctx) {
  const start = new Date(Date.now() - 24 * 3600_000);
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(s.auditLogs)
    .where(and(eq(s.auditLogs.userId, ctx.user.id), eq(s.auditLogs.action, "ai.ask"), gte(s.auditLogs.createdAt, start)));
  return r?.n ?? 0;
}

/** Where this person stands: whether they can ask now, and why not. Used by the screens to explain. */
export async function aiStatus(ctx: Ctx) {
  const audience = audienceOf(ctx), school = schoolAi(ctx);
  let crossBorderRefused = false;
  if (audience === "student") {
    const st = await db.query.students.findFirst({ where: and(eq(s.students.userId, ctx.user.id), eq(s.students.schoolId, ctx.school.id)), columns: { consents: true } });
    crossBorderRefused = refusesAbroad(st?.consents);
  }
  const used = audience ? await usedToday(ctx) : 0;
  const refusal = aiRefusal({ configured: aiConfigured(), platform: await aiPlatform(), school, audience, crossBorderRefused, usedToday: used });
  return { audience, refusal, used, limit: school.dailyLimit, minor: audience === "student" ? (await minorIds(ctx.school.id, [ctx.user.id])).has(ctx.user.id) : false };
}

export async function listConversations(ctx: Ctx) {
  return db.select({ id: s.aiConversations.id, mode: s.aiConversations.mode, title: s.aiConversations.title, updatedAt: s.aiConversations.updatedAt })
    .from(s.aiConversations).where(and(eq(s.aiConversations.userId, ctx.user.id), eq(s.aiConversations.schoolId, ctx.school.id))).orderBy(desc(s.aiConversations.updatedAt)).limit(100);
}

async function ownConversation(ctx: Ctx, id: string) {
  const c = await db.query.aiConversations.findFirst({ where: and(eq(s.aiConversations.id, id), eq(s.aiConversations.userId, ctx.user.id), eq(s.aiConversations.schoolId, ctx.school.id)) });
  if (!c) throw new UserError("Conversation not found.");
  return c;
}

export async function getConversation(ctx: Ctx, id: string) {
  const c = await ownConversation(ctx, id);
  const rows = await db.select().from(s.aiMessages).where(eq(s.aiMessages.conversationId, id)).orderBy(asc(s.aiMessages.createdAt));
  return { id: c.id, mode: c.mode as AiMode, title: c.title, updatedAt: c.updatedAt, messages: rows.map((m) => ({ id: m.id, role: m.role as "user" | "assistant", text: unsealFor(SEAL, m.body), at: m.createdAt })) };
}

export async function deleteConversation(ctx: Ctx, id: string) {
  await ownConversation(ctx, id);
  await db.delete(s.aiConversations).where(eq(s.aiConversations.id, id));
}

/** The one place EDUCOM calls the model. Separate so tests can point ANTHROPIC_BASE_URL at a stand-in. */
async function callModel(model: string, system: string, messages: Anthropic.Beta.BetaMessageParam[]) {
  const client = new Anthropic();
  try {
    const r = await client.beta.messages.create({
      model, max_tokens: 16000, system, messages,
      output_config: { effort: "medium" },
      betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    });
    if (r.stop_reason === "refusal") return { text: "I can't help with that one. Try asking in a different way, or ask your teacher.", model: r.model, input: r.usage.input_tokens, output: r.usage.output_tokens, refused: true };
    const text = r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
    return { text: text || "I couldn't write an answer. Please try again.", model: r.model, input: r.usage.input_tokens, output: r.usage.output_tokens, refused: false };
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) throw new UserError("The AI service is busy. Please try again in a minute.");
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) { console.error("AI provider rejected EDUCOM's key", e.status); throw new UserError("The AI service isn't available right now."); }
    if (e instanceof Anthropic.BadRequestError) { console.error("AI provider refused the request", e.message); throw new UserError("The AI service couldn't take that request."); }
    if (e instanceof Anthropic.APIError) { console.error("AI provider error", e.status); throw new UserError("The AI service isn't available right now. Please try again later."); }
    throw e;
  }
}

/** Asks the model. A new conversation starts when conversationId is missing; writing help takes a task and the text. */
export async function ask(ctx: Ctx, v: { conversationId?: string | null; mode?: AiMode; text: string; task?: WritingTask | null }) {
  await assertFeature(ctx.school.id, "ai");
  const st = await aiStatus(ctx);
  if (st.refusal) throw new UserError(st.refusal);
  const bad = inputRefusal(v.text);
  if (bad) throw new UserError(bad);
  const conv = v.conversationId ? await ownConversation(ctx, v.conversationId) : null;
  const mode = (conv?.mode ?? v.mode ?? "assistant") as AiMode;
  if (!(AI_MODES as readonly string[]).includes(mode)) throw new UserError("Choose assistant, writing help or tutor.");
  if (mode === "writing" && (!v.task || !(v.task in WRITING_TASKS))) throw new UserError("Choose what to do with your writing.");
  const text = await moderate(ctx, "ai", v.text.trim(), { minor: st.minor });
  const prompt = mode === "writing" ? writingPrompt(v.task!, text) : text;
  const earlier = conv ? (await getConversation(ctx, conv.id)).messages.slice(-HISTORY_MAX) : [];
  const platform = await aiPlatform();
  const reply = await callModel(platform.model ?? DEFAULT_MODEL, systemPrompt(mode, st.audience!, st.minor, ctx.school.name),
    [...earlier.map((m) => ({ role: m.role, content: m.text })), { role: "user" as const, content: prompt }]);
  const sec = ctx.school.settings.security;
  const out = screen(reply.text, { strict: sec?.filterStrict, extraWords: sec?.filterExtraWords, minor: st.minor });
  const answer = out.action === "block" ? "That answer was held back by the school's content filter." : out.text;
  const id = await db.transaction(async (tx) => {
    const cid = conv?.id ?? (await tx.insert(s.aiConversations).values({ schoolId: ctx.school.id, userId: ctx.user.id, mode, title: titleFrom(mode === "writing" ? `${WRITING_TASKS[v.task!]}: ${text}` : text) }).returning({ id: s.aiConversations.id }))[0].id;
    await tx.insert(s.aiMessages).values([
      { conversationId: cid, role: "user", body: sealFor(SEAL, prompt) },
      { conversationId: cid, role: "assistant", body: sealFor(SEAL, answer), model: reply.model, inputTokens: reply.input, outputTokens: reply.output },
    ]);
    await tx.update(s.aiConversations).set({ updatedAt: new Date() }).where(eq(s.aiConversations.id, cid));
    return cid;
  });
  await audit(ctx, "ai.ask", "ai_conversation", id, { mode, model: reply.model, inputTokens: reply.input, outputTokens: reply.output, refused: reply.refused, held: out.action === "block" });
  return { conversationId: id, answer, refused: reply.refused, held: out.action === "block", usedToday: st.used + 1, limit: st.limit };
}
