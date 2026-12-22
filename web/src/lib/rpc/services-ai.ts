import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { AiService } from "@educom/brain/api";
import { callOf, invalid, uuid } from "./auth";
import { aiStatus, ask, deleteConversation, getConversation, listConversations, schoolAi, setSchoolAi } from "../ai";
import { AI_MODES, WRITING_TASKS, type AiMode, type WritingTask } from "../ai-rules";
import { Forbidden } from "../auth";

/* AI workspace over the API (C-EDU-091). Same rules as the screens: lib/ai.ts. */
export function aiRoutes(r: ConnectRouter) {
  r.service(AiService, {
    async getAiStatus(_req, hc) {
      const { ctx } = callOf(hc);
      const st = await aiStatus(ctx);
      return { available: !st.refusal, reason: st.refusal ?? undefined, usedToday: st.used, dailyLimit: st.limit };
    },
    async listAiConversations(_req, hc) {
      const { ctx } = callOf(hc);
      return { conversations: (await listConversations(ctx)).map((c) => ({ id: c.id, mode: c.mode, title: c.title, updatedAt: timestampFromDate(c.updatedAt) })) };
    },
    async getAiConversation(req, hc) {
      const { ctx } = callOf(hc);
      const c = await getConversation(ctx, uuid(req.id, "id", true)!);
      return { conversation: { id: c.id, mode: c.mode, title: c.title, updatedAt: timestampFromDate(c.updatedAt) }, messages: c.messages.map((m) => ({ id: m.id, role: m.role, text: m.text, at: timestampFromDate(m.at) })) };
    },
    async askAi(req, hc) {
      const { ctx } = callOf(hc);
      if (!req.conversationId && req.mode && !(AI_MODES as readonly string[]).includes(req.mode)) throw invalid("mode must be assistant, writing or tutor");
      if (req.task && !(req.task in WRITING_TASKS)) throw invalid("task must be improve, simplify, proofread, summarise or formal");
      const a = await ask(ctx, { conversationId: req.conversationId ? uuid(req.conversationId, "conversation_id", true) : null, mode: (req.mode || undefined) as AiMode | undefined, text: req.text, task: (req.task || null) as WritingTask | null });
      return { conversationId: a.conversationId, answer: a.answer, declined: a.refused, heldByFilter: a.held, usedToday: a.usedToday, dailyLimit: a.limit };
    },
    async deleteAiConversation(req, hc) { const { ctx } = callOf(hc); await deleteConversation(ctx, uuid(req.id, "id", true)!); return {}; },
    async getSchoolAiSettings(_req, hc) {
      const { ctx } = callOf(hc);
      if (!ctx.perms.has("settings.manage")) throw new Forbidden("Only school admins see the AI workspace settings.");
      return { settings: schoolAi(ctx) };
    },
    async setSchoolAiSettings(req, hc) {
      const { ctx } = callOf(hc);
      if (!req.settings) throw invalid("settings is required");
      return { settings: await setSchoolAi(ctx, req.settings) };
    },
  });
}
