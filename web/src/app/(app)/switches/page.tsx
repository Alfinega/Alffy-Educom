import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, isNull, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { FEATURES } from "@/lib/rbac";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { QuickForm, RowAction } from "@/components/quick-form";
import { decideWideSwitch, requestWideSwitch, saveSecurity, switchOff, switchOn } from "./actions";

export const metadata: Metadata = { title: "Safety controls" };
const when = (d: Date | null) => d ? d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" }) : "";

export default async function Switches() {
  const ctx = await requirePage("switches.manage", "settings.manage");
  const isSys = ctx.user.systemRole === "system_master" || ctx.user.systemRole === "system_admin";
  const isMaster = ctx.user.systemRole === "system_master";
  // This school's switches, its region's and platform-wide ones. EDUCOM staff also see every region's.
  const rows = await db.select({ k: s.killSwitches, by: s.users.name }).from(s.killSwitches).leftJoin(s.users, eq(s.users.id, s.killSwitches.by))
    .where(or(eq(s.killSwitches.schoolId, ctx.school.id), and(isNull(s.killSwitches.schoolId), isSys ? undefined : or(isNull(s.killSwitches.region), eq(s.killSwitches.region, ctx.school.country)))))
    .orderBy(desc(s.killSwitches.createdAt)).limit(80);
  const live = rows.filter((r) => !r.k.liftedAt && r.k.status === "active");
  const pending = rows.filter((r) => r.k.status === "pending");
  const regions = [...new Set((await db.select({ c: s.schools.country }).from(s.schools)).map((r) => r.c))].sort();
  const sec = ctx.school.settings.security ?? { mfaRoles: [], maxSessions: 5, filterStrict: false, filterExtraWords: [] };
  const name = (f: string, k?: { schoolId: string | null; region: string | null; level: number }) =>
    f === "*" ? (k && !k.schoolId ? (k.region ? `Everything in ${k.region} (read-only)` : "The whole platform (read-only)") : "Whole school (read-only)") : FEATURES[f]?.label ?? f;
  const where = (k: { schoolId: string | null; region: string | null }) => k.schoolId ? null : k.region ? `Region ${k.region}` : "All schools";
  return (
    <div className="space-y-6">
      <div><h1 className="h1">Safety controls</h1><p className="muted">Switch a feature off at once if something goes wrong, for example payments during a suspected fraud or SMS during a leak. Everyone affected sees the reason. Every change is logged.</p>
        {isSys && <p className="mt-2 text-sm"><Link href="/impersonation" className="underline">Support sign-in (sign in as a user, with two approvals)</Link></p>}</div>

      <section className="card space-y-3">
        <h2 className="font-semibold">Switched off now</h2>
        {!live.length && <p className="muted text-sm">Everything is on.</p>}
        {live.map(({ k, by }) => (
          <div key={k.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-red-50 p-3 text-sm">
            <div><b>{name(k.feature, k)}</b>{where(k) && <span className="badge ml-2">{where(k)}</span>}<span className="badge ml-1">Level {k.level}</span> · {k.reason}<div className="muted text-xs">By {by ?? "EDUCOM"} {when(k.createdAt)}{k.liftRequestedBy && " · a System Master has asked to switch it back on; a second must confirm"}</div></div>
            {k.level <= 1
              ? (isMaster ? <RowAction action={switchOn} hidden={{ id: k.id }} label={k.level === 0 ? (k.liftRequestedBy ? "Confirm switching back on" : "Ask to switch back on") : "Switch back on"} /> : <span className="muted text-xs">Only a System Master can switch this back on</span>)
              : ctx.rank >= k.byRank && (k.schoolId || isSys) ? <RowAction action={switchOn} hidden={{ id: k.id }} label="Switch back on" /> : <span className="muted text-xs">Only EDUCOM can switch this back on</span>}
          </div>
        ))}
      </section>

      {ctx.perms.has("switches.manage") && (
        <ActionForm action={switchOff} resetOnSuccess className="card space-y-3">
          <>
            <h2 className="font-semibold">Switch something off</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <div><label className="label" htmlFor="feature">Feature</label><select id="feature" name="feature" className="input">
                {Object.entries(FEATURES).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}
                {isSys && <option value="*">Whole school (freeze, read-only)</option>}
              </select></div>
              {isSys && <div><label className="label" htmlFor="scope">Where</label><select id="scope" name="scope" className="input"><option value="school">This school</option><option value="platform">All schools</option></select></div>}
              <div className={isSys ? "" : "sm:col-span-2"}><label className="label" htmlFor="reason">Reason</label><input id="reason" name="reason" className="input" required /><FormFieldError name="reason" /></div>
            </div>
            <Submit className="btn bg-red-600 hover:bg-red-700">Switch off</Submit>
          </>
        </ActionForm>
      )}

      {isSys && (
        <section className="card space-y-3">
          <h2 className="font-semibold">Region and platform (levels 0 and 1)</h2>
          <p className="muted text-xs">Level 1 switches off a feature, or freezes everything, in one region: a System Admin or Master asks, and a System Master approves. Level 0 freezes the whole platform: a System Master asks and a second System Master approves, both signed in with two-step codes.</p>
          {pending.length > 0 && <div className="space-y-2">
            <h3 className="text-sm font-medium">Waiting for approval</h3>
            {pending.map(({ k, by }) => (
              <div key={k.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 p-3 text-sm">
                <div><b>{name(k.feature, k)}</b> <span className="badge">{where(k)}</span> <span className="badge">Level {k.level}</span> · {k.reason}<div className="muted text-xs">Asked by {by ?? "EDUCOM"} {when(k.createdAt)}</div></div>
                {isMaster && k.by !== ctx.user.id
                  ? <div className="flex gap-2"><RowAction action={decideWideSwitch} hidden={{ id: k.id, decision: "approve" }} label="Approve" className="btn btn-sm bg-red-600 hover:bg-red-700" /><RowAction action={decideWideSwitch} hidden={{ id: k.id, decision: "reject" }} label="Reject" /></div>
                  : <span className="muted text-xs">{k.by === ctx.user.id ? "Waiting for another System Master" : "Waiting for a System Master"}</span>}
              </div>
            ))}
          </div>}
          <QuickForm action={requestWideSwitch} submit="Ask for approval" cols={4} button="btn bg-red-600 hover:bg-red-700" fields={[
            { name: "level", label: "Level", type: "select", options: [{ value: "1", label: "1 · One region" }, ...(isMaster ? [{ value: "0", label: "0 · Whole platform" }] : [])] },
            { name: "region", label: "Region (level 1)", type: "select", options: regions.map((r) => ({ value: r, label: r })) },
            { name: "feature", label: "What", type: "select", options: [{ value: "*", label: "Everything (read-only)" }, ...Object.entries(FEATURES).map(([k, f]) => ({ value: k, label: f.label }))] },
            { name: "reason", label: "Reason", required: true },
          ]} />
        </section>
      )}

      {ctx.perms.has("settings.manage") && (
        <ActionForm action={saveSecurity} className="card space-y-3">
          <>
            <h2 className="font-semibold">Security policy</h2>
            <p className="muted text-xs">You can make these stricter than EDUCOM&apos;s defaults, never looser. System staff always need two-step sign-in.</p>
            <fieldset><legend className="label">Require two-step sign-in for</legend>
              <div className="flex flex-wrap gap-4 text-sm">{([["institution_admin", "Institution Admins"], ["hod", "HODs"], ["staff", "All staff"]] as const).map(([k, l]) => (
                <label key={k} className="flex items-center gap-1"><input type="checkbox" name="mfaRoles" value={k} defaultChecked={(sec.mfaRoles as string[]).includes(k)} /> {l}</label>))}</div></fieldset>
            <div className="grid gap-3 sm:grid-cols-3">
              <div><label className="label" htmlFor="maxSessions">Devices signed in at once (max 5)</label><input id="maxSessions" name="maxSessions" type="number" min={1} max={5} defaultValue={sec.maxSessions} className="input" /><FormFieldError name="maxSessions" /></div>
              <label className="flex items-center gap-2 pt-6 text-sm sm:col-span-2"><input type="checkbox" name="filterStrict" defaultChecked={sec.filterStrict} /> Block swearing instead of hiding it with asterisks</label>
            </div>
            <div><label className="label" htmlFor="filterExtraWords">Extra blocked words (comma or one per line)</label><textarea id="filterExtraWords" name="filterExtraWords" className="input min-h-20" defaultValue={sec.filterExtraWords.join(", ")} /></div>
            <Submit>Save security policy</Submit>
          </>
        </ActionForm>
      )}

      <section className="card">
        <h2 className="mb-2 font-semibold">History</h2>
        <table className="table"><thead><tr><th>What</th><th>Reason</th><th>Off</th><th>Back on</th></tr></thead>
          <tbody>{rows.map(({ k, by }) => <tr key={k.id}><td>{name(k.feature, k)}{where(k) && ` (${where(k)!.toLowerCase()})`} · L{k.level}</td><td>{k.reason}</td><td className="text-xs">{k.status === "pending" ? "Waiting for approval" : k.status === "rejected" ? "Rejected" : when(k.createdAt)} · {by ?? "EDUCOM"}</td><td className="text-xs">{k.liftedAt ? when(k.liftedAt) : "—"}</td></tr>)}</tbody></table>
      </section>
    </div>
  );
}
