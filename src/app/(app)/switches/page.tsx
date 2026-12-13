import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq, isNull, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { FEATURES } from "@/lib/rbac";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { RowAction } from "@/components/quick-form";
import { saveSecurity, switchOff, switchOn } from "./actions";

export const metadata: Metadata = { title: "Safety controls" };
const when = (d: Date | null) => d ? d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" }) : "";

export default async function Switches() {
  const ctx = await requirePage("switches.manage", "settings.manage");
  const isSys = ctx.user.systemRole === "system_master" || ctx.user.systemRole === "system_admin";
  const rows = await db.select({ k: s.killSwitches, by: s.users.name }).from(s.killSwitches).leftJoin(s.users, eq(s.users.id, s.killSwitches.by))
    .where(or(eq(s.killSwitches.schoolId, ctx.school.id), isNull(s.killSwitches.schoolId))).orderBy(desc(s.killSwitches.createdAt)).limit(50);
  const live = rows.filter((r) => !r.k.liftedAt);
  const sec = ctx.school.settings.security ?? { mfaRoles: [], maxSessions: 5, filterStrict: false, filterExtraWords: [] };
  const name = (f: string) => f === "*" ? "Whole school (read-only)" : FEATURES[f]?.label ?? f;
  return (
    <div className="space-y-6">
      <div><h1 className="h1">Safety controls</h1><p className="muted">Switch a feature off at once if something goes wrong, for example payments during a suspected fraud or SMS during a leak. Everyone affected sees the reason. Every change is logged.</p>
        {isSys && <p className="mt-2 text-sm"><Link href="/impersonation" className="underline">Support sign-in (sign in as a user, with two approvals)</Link></p>}</div>

      <section className="card space-y-3">
        <h2 className="font-semibold">Switched off now</h2>
        {!live.length && <p className="muted text-sm">Everything is on.</p>}
        {live.map(({ k, by }) => (
          <div key={k.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-red-50 p-3 text-sm">
            <div><b>{name(k.feature)}</b>{!k.schoolId && <span className="badge ml-2">All schools</span>} · {k.reason}<div className="muted text-xs">By {by ?? "EDUCOM"} {when(k.createdAt)}</div></div>
            {ctx.rank >= k.byRank && (k.schoolId || isSys) ? <RowAction action={switchOn} hidden={{ id: k.id }} label="Switch back on" /> : <span className="muted text-xs">Only EDUCOM can switch this back on</span>}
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
          <tbody>{rows.map(({ k, by }) => <tr key={k.id}><td>{name(k.feature)}{!k.schoolId && " (all schools)"}</td><td>{k.reason}</td><td className="text-xs">{when(k.createdAt)} · {by ?? "EDUCOM"}</td><td className="text-xs">{k.liftedAt ? when(k.liftedAt) : "—"}</td></tr>)}</tbody></table>
      </section>
    </div>
  );
}
