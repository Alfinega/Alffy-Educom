import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { DeviceService } from "@educom/brain/api";
import { callOf, uuid } from "./auth";
import { listDevices, recentPunches, removeDevice, updateDevice } from "../attendance-devices";

/* Attendance devices over the API (C-EDU-092). Same rules as the screens: lib/attendance-devices.ts. */
export function deviceRoutes(r: ConnectRouter) {
  r.service(DeviceService, {
    async listAttendanceDevices(_req, hc) {
      const { ctx } = callOf(hc);
      return { devices: (await listDevices(ctx)).map((d) => ({ id: d.id, name: d.name, location: d.location, audience: d.audience, lateAfter: d.lateAfter, tokenEndsWith: d.tokenHint, active: d.active, lastSeenAt: d.lastSeenAt ? timestampFromDate(d.lastSeenAt) : undefined })) };
    },
    async listDevicePunches(req, hc) {
      const { ctx } = callOf(hc);
      const rows = await recentPunches(ctx, { deviceId: req.deviceId ? uuid(req.deviceId, "device_id", true) : null, limit: req.limit || 100 });
      return { punches: rows.map((p) => ({ id: p.id, deviceId: p.deviceId, device: p.device, code: p.code, at: timestampFromDate(p.at), direction: p.direction, outcome: p.outcome, person: p.person ?? undefined, studentId: p.studentId ?? undefined })) };
    },
    async updateAttendanceDevice(req, hc) {
      const { ctx } = callOf(hc);
      await updateDevice(ctx, uuid(req.id, "id", true)!, { name: req.name, location: req.location, audience: req.audience, lateAfter: req.lateAfter, active: req.active });
      return {};
    },
    async removeAttendanceDevice(req, hc) { const { ctx } = callOf(hc); await removeDevice(ctx, uuid(req.id, "id", true)!); return {}; },
  });
}
