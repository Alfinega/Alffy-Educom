import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { CompetitionService } from "@educom/brain/api";
import { callOf, invalid, uuid } from "./auth";
import { addEntries, competitionView, createCompetition, listCompetitions, removeEntries, setCompetitionClosed, updateCompetition, updateEntries } from "../competitions";
import { ENTRY_STATUSES, parseCategories, type EntryStatus } from "../competition-rules";

/* Competitions over the API (C-EDU-113). The same rules as the screens: lib/competitions.ts. */

type Shown = { id: string; kind: string; name: string; organiser: string; details: string; stages: { name: string; startsOn: string; endsOn: string }[]; categories: string[]; fee: number; closedAt: Date | null; manage: boolean; team: number | null };
const out = (c: Shown) => ({ id: c.id, kind: c.kind, name: c.name, organiser: c.organiser, details: c.details, stages: c.stages, categories: c.categories, fee: BigInt(c.fee), closed: !!c.closedAt, manage: c.manage, team: c.team ?? undefined });
const input = (r: { kind?: string; name: string; organiser?: string; details?: string; stages: { name: string; startsOn: string; endsOn: string }[]; categories: string[]; fee?: bigint }) => ({
  kind: r.kind || undefined, name: r.name, organiser: r.organiser ?? "", details: r.details ?? "", stages: r.stages.map((x) => ({ name: x.name, startsOn: x.startsOn, endsOn: x.endsOn })), categories: parseCategories(r.categories.join("\n")), fee: Number(r.fee ?? 0),
});
const ids = (v: string[], name: string) => v.map((x) => uuid(x, name, true)!);

export function competitionRoutes(r: ConnectRouter) {
  r.service(CompetitionService, {
    async listCompetitions(_req, hc) { return { competitions: (await listCompetitions(callOf(hc).ctx)).map(out) }; },
    async getCompetition(req, hc) {
      const v = await competitionView(callOf(hc).ctx, uuid(req.id, "id", true)!);
      return { competition: out(v), entries: v.entries.map((e) => ({ id: e.id, studentId: e.studentId, name: e.name, className: e.className, category: e.category, stage: e.stage, status: e.status, result: e.result, feeReceived: e.feeReceived ?? undefined })) };
    },
    async createCompetition(req, hc) { return { id: await createCompetition(callOf(hc).ctx, { ...input(req), kind: req.kind || "other" }) }; },
    async updateCompetition(req, hc) { await updateCompetition(callOf(hc).ctx, uuid(req.id, "id", true)!, input(req)); return {}; },
    async setCompetitionClosed(req, hc) { await setCompetitionClosed(callOf(hc).ctx, uuid(req.id, "id", true)!, req.closed); return {}; },
    async addCompetitionEntries(req, hc) { return addEntries(callOf(hc).ctx, uuid(req.id, "id", true)!, ids(req.studentIds, "student_ids"), req.category ?? ""); },
    async updateCompetitionEntries(req, hc) {
      if (req.status && !(ENTRY_STATUSES as readonly string[]).includes(req.status)) throw invalid(`status must be one of: ${ENTRY_STATUSES.join(", ")}.`);
      return { changed: await updateEntries(callOf(hc).ctx, uuid(req.id, "id", true)!, ids(req.entryIds, "entry_ids"), { stage: req.stage, status: (req.status || undefined) as EntryStatus | undefined, result: req.result, category: req.category, feeReceived: req.feeReceived }) };
    },
    async removeCompetitionEntries(req, hc) { return { removed: await removeEntries(callOf(hc).ctx, uuid(req.id, "id", true)!, ids(req.entryIds, "entry_ids")) }; },
  });
}
