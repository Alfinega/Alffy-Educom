import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { ConsentService } from "@educom/brain/api";
import { CONSENT_FIELDS, type Answers, type FieldState } from "../consent-rules";
import { answerConsents, consentForm, consentsOf, recordConsents, schoolConsents, type Need } from "../consents";
import { tForUser } from "../i18n";
import { callOf, invalid, uuid } from "./auth";

/* Parents' consent over the API (C-EDU-133). Same rules as the screens: lib/consents.ts. */

const state = (x: FieldState) => ({ question: x.field, answer: x.value ?? undefined, status: x.status, confirmedBy: x.by ?? undefined, confirmedAt: x.at ? timestampFromDate(x.at) : undefined });
const given = (a: Answers | undefined): Answers => Object.fromEntries(CONSENT_FIELDS.filter((f) => typeof a?.[f] === "boolean").map((f) => [f, a![f]!]));

export function consentRoutes(r: ConnectRouter) {
  r.service(ConsentService, {
    async listConsents(req, hc) {
      const { ctx } = callOf(hc);
      if (req.need && req.need !== "missing" && req.need !== "unconfirmed") throw invalid("need must be missing or unconfirmed");
      const x = await schoolConsents(ctx, { need: (req.need || null) as Need | null, streamId: uuid(req.classId, "class_id"), limit: Math.min(200, Math.max(1, req.limit || 50)), offset: Math.max(0, req.offset) });
      return { total: x.total, learnersCount: x.counts.learners, missingCount: x.counts.missing, unconfirmedCount: x.counts.unconfirmed,
        learners: x.rows.map((l) => ({ studentId: l.id, studentNo: l.studentNo, name: `${l.firstName} ${l.lastName}`, className: l.className, states: l.states.map(state) })) };
    },
    async getConsents(req, hc) {
      const { ctx } = callOf(hc), id = uuid(req.studentId, "student_id", true)!;
      const [x, { t }] = await Promise.all([consentsOf(ctx, id), tForUser(ctx.user.id)]);
      const form = consentForm(t, ctx.school);
      return { studentId: id, states: x.states.map(state), summaryTitle: form.title, summaryLines: [...form.lines, form.noPolicy], summaryVersion: form.version,
        questions: form.questions.map((q) => ({ question: q.field, label: q.label, ask: q.ask, ifNo: q.no })),
        history: x.records.map((h) => ({ source: h.source, via: h.via, answers: h.answers, givenBy: h.givenBy, recordedBy: h.recordedByName, summaryVersion: h.noticeVersion, at: timestampFromDate(h.createdAt) })) };
    },
    async recordConsents(req, hc) {
      const { ctx } = callOf(hc);
      return recordConsents(ctx, uuid(req.studentId, "student_id", true)!, { answers: given(req.answers), givenBy: req.givenBy }, "api");
    },
    async confirmConsents(req, hc) {
      const { ctx } = callOf(hc);
      return answerConsents(ctx, uuid(req.studentId, "student_id", true)!, given(req.answers), { via: "api", language: (await tForUser(ctx.user.id)).locale });
    },
  });
}
