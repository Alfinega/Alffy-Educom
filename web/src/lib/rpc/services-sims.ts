import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { SimService } from "@educom/brain/api";
import { callOf, invalid, notFound, uuid } from "./auth";
import { SIMS, runSim } from "../sims";
import { MODELS } from "../molecules";
import { activityView, closeActivity, createActivity, giveFeedback, listActivities, submitResponse } from "../sim-activities";

/* Science simulations over the API (C-EDU-082). Same rules as the screens: lib/sims.ts and lib/sim-activities.ts. */

type HC = Parameters<typeof callOf>[0];
function lab(hc: HC) {
  const { ctx } = callOf(hc);
  if (!ctx.perms.has("learning.teach") && !ctx.perms.has("learning.study")) throw invalid("Simulations are for teachers and students.");
  return ctx;
}
const opt = <T,>(v: T | null | undefined) => (v == null ? undefined : v);
type Act = { id: string; streamId: string; subjectId: string; simKey: string; title: string; params: Record<string, number>; instructions: string; dueOn: string | null; closed: boolean; createdBy: string; createdAt: Date; responses?: number; answered?: boolean };
const actOut = (a: Act) => ({
  id: a.id, classId: a.streamId, subjectId: a.subjectId, simKey: a.simKey, title: a.title, params: a.params, instructions: a.instructions, dueOn: opt(a.dueOn),
  closed: a.closed, createdBy: a.createdBy, createdAt: timestampFromDate(a.createdAt), answers: a.responses ?? 0, answered: a.answered ?? false,
});
type Resp = { userId: string; name?: string; params: Record<string, number>; answer: string; feedback: string | null; submittedAt: Date };
const ansOut = (r: Resp) => ({ studentId: r.userId, studentName: r.name ?? "", params: r.params, answer: r.answer, feedback: opt(r.feedback), submittedAt: timestampFromDate(r.submittedAt) });
const date = (v: string | undefined) => { if (!v) return null; if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw invalid("due_on must be YYYY-MM-DD"); return v; };

export function simRoutes(r: ConnectRouter) {
  r.service(SimService, {
    async listModels(_req, hc) {
      lab(hc);
      return { models: MODELS.map((m) => ({ key: m.key, name: m.name, formula: m.formula, subject: m.subject, shape: m.shape, atoms: m.atoms.map((a) => ({ element: a.el, x: a.x, y: a.y, z: a.z })), bonds: m.bonds })) };
    },
    async listSimulations(_req, hc) {
      lab(hc);
      return { simulations: SIMS.map((s) => ({ ...s, params: s.params.map((p) => ({ ...p, options: p.options ?? [] })) })) };
    },
    async runSimulation(req, hc) {
      lab(hc);
      const r = runSim(req.key, req.params);
      if (!r) throw notFound("No simulation with that key.");
      return { params: r.params, outputs: r.outputs.map((o) => ({ key: o.key, label: o.label, unit: o.unit, value: opt(o.value), text: opt(o.text) })) };
    },
    async listSimActivities(_req, hc) {
      return { activities: (await listActivities(lab(hc))).map(actOut) };
    },
    async getSimActivity(req, hc) {
      const v = await activityView(lab(hc), uuid(req.id, "id", true)!);
      return { activity: actOut({ ...v.activity, responses: v.role === "teacher" ? v.responses.length : undefined, answered: v.role === "student" && v.responses.length > 0 }), role: v.role, answers: v.responses.map(ansOut) };
    },
    async createSimActivity(req, hc) {
      const ctx = lab(hc);
      const a = await createActivity(ctx, { streamId: uuid(req.classId, "class_id", true)!, subjectId: uuid(req.subjectId, "subject_id", true)!, simKey: req.simKey, params: req.params, instructions: req.instructions, dueOn: date(req.dueOn) });
      const v = await activityView(ctx, a.id);
      return { activity: actOut({ ...v.activity, responses: 0 }) };
    },
    async submitSimAnswer(req, hc) {
      const ctx = lab(hc);
      const r = await submitResponse(ctx, uuid(req.id, "id", true)!, { answer: req.answer, params: req.params });
      return { answer: ansOut({ ...r, name: "" }) };
    },
    async replySimAnswer(req, hc) {
      const ctx = lab(hc);
      const r = await giveFeedback(ctx, uuid(req.id, "id", true)!, uuid(req.studentId, "student_id", true)!, req.feedback);
      return { answer: ansOut(r) };
    },
    async closeSimActivity(req, hc) {
      const ctx = lab(hc);
      const id = uuid(req.id, "id", true)!;
      await closeActivity(ctx, id, req.closed);
      const v = await activityView(ctx, id);
      return { activity: actOut({ ...v.activity, responses: v.responses.length }) };
    },
  });
}
