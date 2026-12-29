import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { SharedScreenService } from "@educom/brain/api";
import { boardOf, listScreens, revokeScreen, signOutDevice, updateScreen } from "../shared-screens";
import { callOf, invalid, notFound, uuid } from "./auth";

/* Shared screens over the API (C-EDU-123). Same rules as the pages: lib/shared-screens.ts. */
type Listed = Awaited<ReturnType<typeof listScreens>>[number];
const out = (x: Listed) => ({ id: x.id, name: x.name, classId: x.streamId ?? undefined, className: x.className ?? undefined, boards: x.boards, pollIds: x.pollIds, state: x.state, until: x.until, maxDevices: x.maxDevices, codeEndsWith: x.codeHint,
  devices: x.devices.map((d) => ({ id: d.id, name: d.name, lastSeenAt: timestampFromDate(d.lastSeenAt) })) });

export function sharedScreenRoutes(r: ConnectRouter) {
  r.service(SharedScreenService, {
    async listSharedScreens(_req, hc) { return { screens: (await listScreens(callOf(hc).ctx)).map(out) }; },
    async getSharedScreenBoard(req, hc) {
      const { ctx } = callOf(hc), id = uuid(req.id, "id", true)!;
      const x = (await listScreens(ctx)).find((y) => y.id === id);
      if (!x) throw notFound("No shared screen with that id.");
      if (x.state !== "on") throw invalid("This screen isn't on, so it shows nothing.");
      const d = await boardOf({ ...x, schoolId: ctx.school.id }, ctx.school.settings.timetable);
      return {
        votes: (d.polls ?? []).map((p) => ({ pollId: p.id, title: p.title, state: p.state, closesAt: timestampFromDate(p.closesAt), totalsShown: p.view, votesCounted: p.total, totals: p.rows.map((y) => ({ label: y.label, votes: y.votes, percent: y.pct })) })),
        lessons: (d.lessons?.rows ?? []).map((y) => ({ period: y.period, time: y.time, subject: y.subject, room: y.room ?? undefined })),
        notices: (d.notices ?? []).map((y) => ({ title: y.title, body: y.body, at: timestampFromDate(y.at) })),
        events: (d.events ?? []).map((y) => ({ title: y.title, place: y.place, day: y.day, time: y.time ?? undefined })),
      };
    },
    async updateSharedScreen(req, hc) {
      const { ctx } = callOf(hc), id = uuid(req.id, "id", true)!;
      await updateScreen(ctx, id, { name: req.name, streamId: uuid(req.classId, "class_id") ?? null, boards: req.boards, pollIds: req.pollIds.map((p, i) => uuid(p, `poll_ids[${i}]`, true)!), until: req.until, maxDevices: req.maxDevices });
      return { screen: out((await listScreens(ctx)).find((y) => y.id === id)!) };
    },
    async turnOffSharedScreen(req, hc) { return { signedOut: await revokeScreen(callOf(hc).ctx, uuid(req.id, "id", true)!) }; },
    async signOutSharedScreenDevice(req, hc) { await signOutDevice(callOf(hc).ctx, uuid(req.id, "id", true)!, uuid(req.deviceId, "device_id", true)!); return {}; },
  });
}
