import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { listDevices, recentPunches } from "@/lib/attendance-devices";
import { OUTCOME_LABEL } from "@/lib/device-rules";
import { QuickForm, RowAction } from "@/components/quick-form";
import { addDeviceAction, newTokenAction, removeDeviceAction, updateDeviceAction } from "./actions";
import { getT } from "@/lib/i18n";
import { getLoc } from "@/lib/i18n";
import { fill } from "@/lib/i18n-dict";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Attendance devices") };
}
const when = (d: Date, loc = "en-GB") => new Intl.DateTimeFormat(loc, { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala" }).format(d);
const AUD = [{ value: "both", label: "Students and staff" }, { value: "students", label: "Students" }, { value: "staff", label: "Staff" }];

/** Attendance from biometric devices (C-EDU-092). */
export default async function Devices() {
  const { t } = await getT();
  const loc = await getLoc();
  const ctx = await requireCtx();
  if (!ctx.perms.has("settings.manage")) redirect("/attendance");
  const [devices, punches] = await Promise.all([listDevices(ctx), recentPunches(ctx, { limit: 50 })]);
  return (
    <div className="space-y-6">
      <div><h1 className="h1">{t("Attendance devices")}</h1>
        <p className="muted">{t("Fingerprint, face or card readers at the gate can mark attendance. Fingerprints and faces stay on the device: EDUCOM only gets the person's number and the time. When you enrol someone on the device, give them their admission number (students) or staff number (staff). The first arrival on a school day marks them present, or late after the time you set; it never changes a mark a teacher already made.")}</p></div>
      <QuickForm action={addDeviceAction} title={t("Add a device")} cols={4} reset={false} submit={t("Add device")} fields={[
        { name: "name", label: t("Name"), required: true, placeholder: t("Main gate") },
        { name: "location", label: t("Where it is"), placeholder: t("Front gate") },
        { name: "audience", label: t("Who uses it"), type: "select", options: AUD.map((o) => ({ ...o, label: t(o.label) })), defaultValue: "both" },
        { name: "lateAfter", label: t("Late after (HH:MM)"), type: "time", defaultValue: "08:00" },
      ]} />
      <section className="space-y-3"><h2 className="h2">{t("Devices (")}{devices.length})</h2>
        {devices.length ? devices.map((d) => (
          <div key={d.id} className="card space-y-2" data-testid="device">
            <p className="text-sm"><b>{d.name}</b>{d.location ? ` · ${d.location}` : ""}{" "}{t("· token ending")}{" "}{d.tokenHint} · {t(d.active ? "on" : "switched off")} · {d.lastSeenAt ? fill(t("last heard from %s"), when(d.lastSeenAt, loc)) : t("not heard from yet")}</p>
            <QuickForm action={updateDeviceAction} hidden={{ id: d.id }} cols={6} reset={false} fields={[
              { name: "name", label: t("Name"), defaultValue: d.name }, { name: "location", label: t("Where it is"), defaultValue: d.location },
              { name: "audience", label: t("Who uses it"), type: "select", options: AUD.map((o) => ({ ...o, label: t(o.label) })), defaultValue: d.audience },
              { name: "lateAfter", label: t("Late after"), type: "time", defaultValue: d.lateAfter },
              { name: "active", label: "On", type: "checkbox", defaultValue: d.active ? 1 : 0 },
            ]} />
            <div className="flex flex-wrap gap-2"><RowAction action={newTokenAction} hidden={{ id: d.id }} label={t("New token")} /><RowAction action={removeDeviceAction} hidden={{ id: d.id }} label={t("Remove device")} /></div>
          </div>)) : <p className="muted text-sm">{t("No devices yet.")}</p>}
      </section>
      <section className="space-y-2"><h2 className="h2">{t("Recent readings")}</h2>
        {punches.length ? <div className="card overflow-x-auto p-0"><table className="table text-sm" data-testid="punches"><thead><tr><th>{t("Time")}</th><th>{t("Device")}</th><th>{t("Number")}</th><th>{t("Person")}</th><th>{t("Result")}</th></tr></thead>
          <tbody>{punches.map((p) => <tr key={p.id}><td>{when(p.at, loc)}</td><td>{p.device}</td><td className="font-mono">{p.code}</td><td>{p.person ?? ""}</td><td>{OUTCOME_LABEL[p.outcome] ? t(OUTCOME_LABEL[p.outcome]) : p.outcome}</td></tr>)}</tbody></table></div>
          : <p className="muted text-sm">{t("Nothing received yet.")}</p>}
      </section>
      <details className="card text-sm"><summary className="cursor-pointer font-semibold">{t("For the person setting up the device")}</summary>
        <p className="mt-2">{t("Send readings to")}{" "}<code>/api/devices/punches</code>{" "}{t("on this site with")}{" "}<code>{"Authorization: Bearer"}</code>{" "}{t("and the device token, as JSON:")}{" "}<code>{`{"punches":[{"code":"ADM/2023/0010","at":"2026-12-22T07:58:00+03:00","direction":"in"}]}`}</code>{t(". Up to 500 at a time; each reading counts once, so resending is safe. Most devices need a small connector program that reads their log and sends it here.")}</p></details>
    </div>
  );
}
