import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, isNull, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { FEATURES, rankOf, ROLE_LABEL, STRIKES } from "@/lib/rbac";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { RowAction } from "@/components/quick-form";
import { applySanction, changeEmail, liftSanction, resetPassword, setSafeguardingLead, userAction } from "../actions";
import { idParam } from "@/lib/ids";

export const metadata: Metadata = { title: "Manage user" };
const when = (d: Date | null) => d ? d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" }) : "—";

export default async function ManageUser({ params }: PageProps<"/users/[id]">) {
  const ctx = await requirePage("members.manage", "users.discipline");
  const id = idParam((await params).id);
  const u = await db.query.users.findFirst({ where: eq(s.users.id, id) });
  if (!u || u.deletedAt) notFound();
  const ms = await db.select().from(s.memberships).where(and(eq(s.memberships.userId, id), eq(s.memberships.schoolId, ctx.school.id)));
  if (!ms.length && !ctx.user.systemRole) notFound();
  const [sanctions, sessions] = await Promise.all([
    db.select({ x: s.userSanctions, by: s.users.name }).from(s.userSanctions).leftJoin(s.users, eq(s.users.id, s.userSanctions.by))
      .where(and(eq(s.userSanctions.userId, id), or(isNull(s.userSanctions.schoolId), eq(s.userSanctions.schoolId, ctx.school.id)))).orderBy(desc(s.userSanctions.createdAt)),
    db.select({ id: s.sessions.id }).from(s.sessions).where(eq(s.sessions.userId, id)),
  ]);
  const admin = ctx.perms.has("members.manage");
  const sys = ctx.user.systemRole === "system_master" || ctx.user.systemRole === "system_admin";
  const above = ctx.rank > rankOf(ms, u.systemRole) || (ctx.user.systemRole === "system_master" && u.systemRole === "system_master");
  const levels = admin ? (sys ? [1, 2, 3, 4, 5] : [1, 2, 3, 4]) : [1, 2];
  const now = new Date();
  const active = (x: typeof s.userSanctions.$inferSelect) => !x.liftedAt && (!x.expiresAt || x.expiresAt > now);
  const op = (o: string, label: string, cls?: string) => <RowAction action={userAction} hidden={{ userId: id, op: o }} label={label} className={cls} />;

  return (
    <div className="space-y-6">
      <Link href="/users" className="text-sm text-stone-500">← Users</Link>
      <div><h1 className="h1">{u.name}</h1><p className="muted">{u.email} · {ms.map((m) => ROLE_LABEL[m.role] + (m.department ? ` · ${m.department}` : "")).join(", ")}</p></div>
      {!above && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">This person is at your level or above, so you can only view their record.</p>}

      <div className="grid gap-4 md:grid-cols-3">
        <div className="card text-sm"><div className="muted text-xs">Last sign-in</div>{when(u.lastLoginAt)}<div className="muted mt-2 text-xs">Signed in on</div>{sessions.length} device{sessions.length === 1 ? "" : "s"}</div>
        <div className="card text-sm"><div className="muted text-xs">Two-step sign-in</div>{u.twoFactorEnabled ? "On" : "Off"}{u.mfaRequired && <div className="badge mt-1">Required by admin</div>}</div>
        <div className="card text-sm"><div className="muted text-xs">Password</div>{u.mustChangePassword ? "Temporary, must change at next sign-in" : "Set by the user"}
          {u.lockedUntil && u.lockedUntil > now && <div className="mt-1 text-red-700">Locked out until {when(u.lockedUntil)} after failed sign-ins</div>}</div>
      </div>

      {above && admin && (
        <section className="card space-y-3">
          <h2 className="font-semibold">Account</h2>
          <div className="flex flex-wrap gap-2">
            <ActionForm action={resetPassword} className="inline-block"><input type="hidden" name="userId" value={id} /><Submit className="btn-secondary btn-sm">Reset password</Submit></ActionForm>
            {op("end_sessions", "Sign out everywhere")}
            {u.lockedUntil && u.lockedUntil > now && op("unlock", "Unlock")}
            {u.mfaRequired ? op("unrequire_mfa", "Stop requiring two-step") : op("require_mfa", "Require two-step sign-in")}
            {u.twoFactorEnabled && op("reset_mfa", "Reset two-step (lost phone)")}
          </div>
          <ActionForm action={changeEmail} className="flex flex-wrap items-end gap-2">
            <><input type="hidden" name="userId" value={id} />
              <div><label className="label" htmlFor="email">Change email</label><input id="email" name="email" type="email" className="input w-72" defaultValue={u.email} required /><FormFieldError name="email" /></div>
              <Submit className="btn-secondary btn-sm">Save email</Submit></>
          </ActionForm>
          {ms.filter((m) => m.role === "staff" || m.role === "hod").map((m) => (
            <div key={m.id} className="text-sm">Safeguarding lead ({ROLE_LABEL[m.role]}{m.department ? `, ${m.department}` : ""}): <b>{m.attributes.safeguardingLead ? "Yes" : "No"}</b>{" "}
              <RowAction action={setSafeguardingLead} hidden={{ membershipId: m.id, on: m.attributes.safeguardingLead ? "0" : "1" }} label={m.attributes.safeguardingLead ? "Remove" : "Make safeguarding lead"} /></div>
          ))}
        </section>
      )}

      {above && (
        <ActionForm action={applySanction} resetOnSuccess className="card space-y-3">
          <>
            <h2 className="font-semibold">Give a strike</h2>
            <p className="muted text-xs">1 warning · 2 restrict features for up to 30 days · 3 suspend (read-only; a child&apos;s parent is told) · 4 lock the account, data kept{sys ? " · 5 terminate" : ""}. Everything is logged permanently.</p>
            <input type="hidden" name="userId" value={id} />
            <div className="grid gap-3 sm:grid-cols-4">
              <div><label className="label" htmlFor="level">Strike</label><select id="level" name="level" className="input">{levels.map((l) => <option key={l} value={l}>{l} · {STRIKES[l]}</option>)}</select></div>
              <div><label className="label" htmlFor="days">Days (blank = until lifted)</label><input id="days" name="days" type="number" min={1} max={3650} className="input" /><FormFieldError name="days" /></div>
              {sys && <div><label className="label" htmlFor="scope">Applies to</label><select id="scope" name="scope" className="input"><option value="school">This school</option><option value="platform">All of EDUCOM</option></select></div>}
              <div className="sm:col-span-4"><label className="label" htmlFor="reason">Reason (the person sees this)</label><input id="reason" name="reason" className="input" required /><FormFieldError name="reason" /></div>
            </div>
            <fieldset><legend className="label">Features to restrict (strike 2 only)</legend>
              <div className="flex flex-wrap gap-3 text-sm">{Object.entries(FEATURES).map(([k, f]) => <label key={k} className="flex items-center gap-1"><input type="checkbox" name="features" value={k} /> {f.label}</label>)}</div>
              <FormFieldError name="features" />
            </fieldset>
            <Submit className="btn">Apply</Submit>
          </>
        </ActionForm>
      )}

      <section className="card space-y-2">
        <h2 className="font-semibold">History</h2>
        {!sanctions.length && <p className="muted text-sm">No strikes.</p>}
        {sanctions.map(({ x, by }) => (
          <div key={x.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 py-2 text-sm last:border-0">
            <div><span className={`badge ${active(x) ? "bg-amber-100 text-amber-800" : ""}`}>{x.level} · {STRIKES[x.level]}</span> {x.reason}
              {x.features.length > 0 && <span className="muted"> ({x.features.map((f) => FEATURES[f]?.label ?? f).join(", ")})</span>}
              <div className="muted text-xs">By {by ?? "system"} on {when(x.createdAt)}{x.schoolId ? "" : " · all of EDUCOM"}{x.expiresAt ? ` · until ${when(x.expiresAt)}` : ""}{x.liftedAt ? ` · lifted ${when(x.liftedAt)}` : ""}</div></div>
            {active(x) && ctx.rank >= x.byRank && <RowAction action={liftSanction} hidden={{ id: x.id }} label="Lift" />}
          </div>
        ))}
      </section>
    </div>
  );
}
