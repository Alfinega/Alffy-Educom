import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { timestampDate, timestampFromDate } from "@bufbuild/protobuf/wkt";
import { HelpRequestService } from "@educom/brain/api";
import { callOf, invalid, uuid } from "./auth";
import { askHelp, closeHelp, listRequests, myTeachers, replyHelp, requestView, setSession } from "../questions";
import type { HelpStatus } from "../question-rules";

/* Questions and feedback over the API (C-EDU-115): only what the key's owner sent or was sent. Reading other people's questions
   to keep students safe stays on the screens, like safeguarding notes. */

type Row = Awaited<ReturnType<typeof listRequests>>[number];
const out = (r: Row) => ({ id: r.id, kind: r.kind, title: r.title, status: r.status, from: r.from, to: r.to ?? undefined, subject: r.subject ?? undefined, sessionAt: r.sessionAt ? timestampFromDate(r.sessionAt) : undefined, sessionPlace: r.sessionPlace || undefined, createdAt: timestampFromDate(r.createdAt), updatedAt: timestampFromDate(r.updatedAt) });
const id = (v: string) => uuid(v, "id", true)!;

export function questionRoutes(r: ConnectRouter) {
  r.service(HelpRequestService, {
    async listHelpRequests(req, hc) {
      if (req.box && !["mine", "to_me"].includes(req.box)) throw invalid("box must be one of: mine, to_me.");
      if (req.status && !["open", "answered", "closed"].includes(req.status)) throw invalid("status must be one of: open, answered, closed.");
      return { requests: (await listRequests(callOf(hc).ctx, (req.box || "mine") as "mine", (req.status || undefined) as HelpStatus | undefined)).map(out) };
    },
    async getHelpRequest(req, hc) {
      const v = await requestView(callOf(hc).ctx, id(req.id));
      return { request: out(v), messages: v.messages.map((m) => ({ id: m.id, from: m.name, mine: m.mine, body: m.body, createdAt: timestampFromDate(m.createdAt) })) };
    },
    async listHelpTeachers(_req, hc) { return { teachers: (await myTeachers(callOf(hc).ctx)).map((x) => ({ userId: x.userId, name: x.name, subjectId: x.subjectId, subject: x.subject })) }; },
    async createHelpRequest(req, hc) { return { id: await askHelp(callOf(hc).ctx, { kind: req.kind, title: req.title, body: req.body, toUserId: req.toUserId, subjectId: req.subjectId || undefined }) }; },
    async replyHelpRequest(req, hc) { await replyHelp(callOf(hc).ctx, id(req.id), req.body); return {}; },
    async setHelpSession(req, hc) {
      if (!req.at) throw invalid("at is needed.");
      await setSession(callOf(hc).ctx, id(req.id), timestampDate(req.at), req.place);
      return {};
    },
    async closeHelpRequest(req, hc) { await closeHelp(callOf(hc).ctx, id(req.id)); return {}; },
  });
}
