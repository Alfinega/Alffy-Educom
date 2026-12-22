import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { NetworkService } from "@educom/brain/api";
import { callOf, invalid, page, pageInfo, uuid } from "./auth";
import { answerConnection, connections, myProfile, removeConnection, requestConnection, saveProfile, searchProfiles, type ProfileOut } from "../network";

const ts = (d: Date | null | undefined) => (d ? timestampFromDate(d) : undefined);
const out = (p: ProfileOut) => ({ ...p, yearsTeaching: p.yearsTeaching ?? undefined });
function staff(hc: Parameters<typeof callOf>[0]) {
  const { ctx } = callOf(hc);
  if (!ctx.perms.has("hr.self")) throw invalid("The professional network is for staff.");
  return ctx;
}

/** The staff professional network on the developer API (C-EDU-072, D-EDU-104). */
export function networkRoutes(r: ConnectRouter) {
  r.service(NetworkService, {
    async getMyProfile(_req, hc) {
      return { profile: out(await myProfile(staff(hc))) };
    },
    async saveMyProfile(req, hc) {
      const ctx = staff(hc);
      const note = await saveProfile(ctx, { headline: req.headline, about: req.about, skills: req.skills, yearsTeaching: req.yearsTeaching ?? null, openToMentor: req.openToMentor, listed: req.listed });
      return { profile: out(await myProfile(ctx)), note };
    },
    async searchProfiles(req, hc) {
      const ctx = staff(hc), p = page(req.page);
      const r = await searchProfiles(ctx, { query: (req.query ?? "").slice(0, 100), mentorsOnly: req.mentorsOnly, limit: p.limit, offset: p.offset });
      return { people: r.people.map(out), page: pageInfo(p, r.people.length, r.total) };
    },
    async listConnections(_req, hc) {
      const c = await connections(staff(hc));
      const map = (x: (typeof c.connected)[number]) => ({ connectionId: x.connectionId, status: x.status, note: x.note, person: out(x.person), createdAt: ts(x.createdAt), decidedAt: ts(x.decidedAt) });
      return { connected: c.connected.map(map), incoming: c.incoming.map(map), outgoing: c.outgoing.map(map) };
    },
    async requestConnection(req, hc) {
      const r = await requestConnection(staff(hc), uuid(req.userId, "user_id", true)!, req.note ?? "");
      return { connectionId: r.id, note: r.note };
    },
    async answerConnection(req, hc) {
      return { note: await answerConnection(staff(hc), uuid(req.connectionId, "connection_id", true)!, req.accept) };
    },
    async removeConnection(req, hc) {
      return { note: await removeConnection(staff(hc), uuid(req.connectionId, "connection_id", true)!) };
    },
  });
}
