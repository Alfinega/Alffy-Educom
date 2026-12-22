import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { listDevices, recentPunches } from "@/lib/attendance-devices";
import { OUTCOME_LABEL } from "@/lib/device-rules";
import { QuickForm, RowAction } from "@/components/quick-form";
import { addDeviceAction, newTokenAction, removeDeviceAction, updateDeviceAction } from "./actions";

export const metadata: Metadata = { title: "Attendance devices" };
const when = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala" }).format(d);
const AUD = [{ value: "both", label: "Students and staff" }, { value: "students", label: "Students" }, { value: "staff", label: "Staff" }];

/** Attendance from biometric devices (C-EDU-092). */
export default async function Devices() {
  const ctx = await requireCtx();
  if (!ctx.perms.has("settings.manage")) redirect("/attendance");
  const [devices, punches] = await Promise.all([listDevices(ctx), recentPunches(ctx, { limit: 50 })]);
  return (
    <div className="space-y-6">
      <div><h1 className="h1">Attendance devices</h1>
        <p className="muted">Fingerprint, face or card readers at the gate can mark attendance. Fingerprints and faces stay on the device: EDUCOM only gets the person&apos;s number and the time. When you enrol someone on the device, give them their admission number (students) or staff number (staff). The first arrival on a school day marks them present, or late after the time you set; it never changes a mark a teacher already made.</p></div>
      <QuickForm action={addDeviceAction} title="Add a device" cols={4} reset={false} submit="Add device" fields={[
        { name: "name", label: "Name", required: true, placeholder: "Main gate" },
        { name: "location", label: "Where it is", placeholder: "Front gate" },
        { name: "audience", label: "Who uses it", type: "select", options: AUD, defaultValue: "both" },
        { name: "lateAfter", label: "Late after (HH:MM)", type: "time", defaultValue: "08:00" },
      ]} />
      <section className="space-y-3"><h2 className="h2">Devices ({devices.length})</h2>
        {devices.length ? devices.map((d) => (
          <div key={d.id} className="card space-y-2" data-testid="device">
            <p className="text-sm"><b>{d.name}</b>{d.location ? ` · ${d.location}` : ""} · token ending {d.tokenHint} · {d.active ? "on" : "switched off"} · {d.lastSeenAt ? `last heard from ${when(d.lastSeenAt)}` : "not heard from yet"}</p>
            <QuickForm action={updateDeviceAction} hidden={{ id: d.id }} cols={6} reset={false} fields={[
              { name: "name", label: "Name", defaultValue: d.name }, { name: "location", label: "Where it is", defaultValue: d.location },
              { name: "audience", label: "Who uses it", type: "select", options: AUD, defaultValue: d.audience },
              { name: "lateAfter", label: "Late after", type: "time", defaultValue: d.lateAfter },
              { name: "active", label: "On", type: "checkbox", defaultValue: d.active ? 1 : 0 },
            ]} />
            <div className="flex flex-wrap gap-2"><RowAction action={newTokenAction} hidden={{ id: d.id }} label="New token" /><RowAction action={removeDeviceAction} hidden={{ id: d.id }} label="Remove device" /></div>
          </div>)) : <p className="muted text-sm">No devices yet.</p>}
      </section>
      <section className="space-y-2"><h2 className="h2">Recent readings</h2>
        {punches.length ? <div className="card overflow-x-auto p-0"><table className="table text-sm" data-testid="punches"><thead><tr><th>Time</th><th>Device</th><th>Number</th><th>Person</th><th>Result</th></tr></thead>
          <tbody>{punches.map((p) => <tr key={p.id}><td>{when(p.at)}</td><td>{p.device}</td><td className="font-mono">{p.code}</td><td>{p.person ?? ""}</td><td>{OUTCOME_LABEL[p.outcome] ?? p.outcome}</td></tr>)}</tbody></table></div>
          : <p className="muted text-sm">Nothing received yet.</p>}
      </section>
      <details className="card text-sm"><summary className="cursor-pointer font-semibold">For the person setting up the device</summary>
        <p className="mt-2">Send readings to <code>/api/devices/punches</code> on this site with <code>Authorization: Bearer</code> and the device token, as JSON: <code>{`{"punches":[{"code":"ADM/2023/0010","at":"2026-12-22T07:58:00+03:00","direction":"in"}]}`}</code>. Up to 500 at a time; each reading counts once, so resending is safe. Most devices need a small connector program that reads their log and sends it here.</p></details>
    </div>
  );
}
