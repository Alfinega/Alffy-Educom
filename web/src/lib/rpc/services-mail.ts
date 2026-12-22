import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { MailService } from "@educom/brain/api";
import { callOf, invalid, uuid } from "./auth";
import { deleteDraft, getMail, listMail, mailContacts, markMail, moveMail, saveDraft, sendMail, unreadCount } from "../school-mail";
import { FOLDERS, type Folder } from "../mail-rules";
import { ROLE_LABEL } from "../rbac";

/* School mail over the API (C-EDU-089). Same rules as the screens: lib/school-mail.ts. */
const ids = (xs: string[], f: string) => xs.map((x) => uuid(x, f, true)!);

export function mailRoutes(r: ConnectRouter) {
  r.service(MailService, {
    async listMail(req, hc) {
      const { ctx } = callOf(hc);
      const folder = (req.folder || "inbox") as Folder;
      if (!(FOLDERS as readonly string[]).includes(folder)) throw invalid("folder must be inbox, sent, drafts, archive or trash");
      const [rows, unread] = await Promise.all([listMail(ctx, folder, req.query), unreadCount(ctx)]);
      return { messages: rows.map((m) => ({ id: m.id, fromId: m.fromId, fromName: m.from, toNames: m.to, subject: m.subject, snippet: m.snippet, at: timestampFromDate(m.at), unread: m.unread, mine: m.mine })), unreadInInbox: unread };
    },
    async getMail(req, hc) {
      const { ctx } = callOf(hc);
      const t = await getMail(ctx, uuid(req.id, "id", true)!);
      const p = (x: { id: string; name: string }) => ({ userId: x.id, name: x.name });
      return { id: t.id, subject: t.subject, folder: t.folder, draft: t.draft, conversation: t.messages.map((m) => ({ id: m.id, from: { userId: m.fromId, name: m.from }, to: m.to.map(p), cc: m.cc.map(p), subject: m.subject, body: m.body, at: timestampFromDate(m.at) })) };
    },
    async listMailContacts(_req, hc) {
      const { ctx } = callOf(hc);
      const c = await mailContacts(ctx);
      return { people: c.people.map((x) => ({ userId: x.userId, name: x.name, role: ROLE_LABEL[x.role] })), classes: c.classes.map((x) => ({ classId: x.id, name: x.name })) };
    },
    async sendMail(req, hc) {
      const { ctx } = callOf(hc);
      for (const g of req.classes) if (!["students", "parents"].includes(g.who)) throw invalid("classes[].who must be students or parents");
      const id = await sendMail(ctx, {
        to: ids(req.to, "to"), cc: ids(req.cc, "cc"), classes: req.classes.map((g) => ({ streamId: uuid(g.classId, "class_id", true)!, who: g.who as "students" | "parents" })),
        subject: req.subject, body: req.body, replyToId: req.replyToId ? uuid(req.replyToId, "reply_to_id", true) : null, draftId: req.draftId ? uuid(req.draftId, "draft_id", true) : null,
      });
      return { id };
    },
    async saveMailDraft(req, hc) {
      const { ctx } = callOf(hc);
      const id = await saveDraft(ctx, { id: req.draftId ? uuid(req.draftId, "draft_id", true) : null, to: ids(req.to, "to"), cc: ids(req.cc, "cc"), subject: req.subject, body: req.body, replyToId: req.replyToId ? uuid(req.replyToId, "reply_to_id", true) : null });
      return { id };
    },
    async deleteMailDraft(req, hc) { const { ctx } = callOf(hc); await deleteDraft(ctx, uuid(req.id, "id", true)!); return {}; },
    async moveMail(req, hc) {
      const { ctx } = callOf(hc);
      if (!["inbox", "archive", "trash", "sent", "gone"].includes(req.folder)) throw invalid("folder must be inbox, archive, trash, sent or gone");
      await moveMail(ctx, uuid(req.id, "id", true)!, req.folder as never);
      return {};
    },
    async markMail(req, hc) { const { ctx } = callOf(hc); await markMail(ctx, uuid(req.id, "id", true)!, req.read); return {}; },
  });
}
