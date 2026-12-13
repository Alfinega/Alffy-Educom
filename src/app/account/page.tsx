import type { Metadata } from "next";
import Link from "next/link";
import QRCode from "qrcode";
import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireCtx } from "@/lib/auth";
import { twoFactorState } from "@/lib/two-factor";
import { ActionForm, Submit } from "@/components/action-form";
import { RowAction } from "@/components/quick-form";
import { STRIKES } from "@/lib/rbac";
import { activeSanctions } from "@/lib/safety";
import { cancelMfaSetup, changePassword, confirmMfa, disableMfa, endSession, newRecoveryCodes, startMfa } from "./actions";
import { logout } from "../login/actions";
import { SupportBanner } from "@/components/support-banner";

export const metadata: Metadata = { title: "My account" };

const when = (d: Date | null) => d ? d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" }) : "—";
const device = (ua: string | null) => !ua ? "Unknown device" : /iPhone|Android|Mobile/i.test(ua) ? "Phone" : /Windows/.test(ua) ? "Windows computer" : /Mac OS/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux computer" : "Browser";

const withinTenMinutes = (d: Date) => Date.now() - d.getTime() < 10 * 60_000;

export default async function Account() {
  const ctx = await requireCtx();
  const [u, sessions, sanctions, tf] = await Promise.all([
    db.query.users.findFirst({ where: eq(s.users.id, ctx.user.id) }),
    db.select().from(s.sessions).where(and(eq(s.sessions.userId, ctx.user.id), isNull(s.sessions.impersonatedBy))).orderBy(desc(s.sessions.lastSeenAt)),
    activeSanctions(ctx.user.id),
    twoFactorState(ctx.user.id, ctx.user.email).catch(() => null),
  ]);
  const pending = tf && !u?.twoFactorEnabled ? tf.key : null;
  // Better Auth stamps updatedAt when two-step turns on; show the backup codes for the first 10 minutes only.
  const justOn = !!u?.twoFactorEnabled && withinTenMinutes(u.updatedAt);
  const qr = pending ? await QRCode.toString(tf!.uri, { type: "svg", margin: 1, width: 180 }) : null;
  const forced = !ctx.impersonation && (ctx.mustChangePassword || ctx.needsMfaSetup);
  // Support sign-ins the user has been told about (not those held back for a legal hold or child-safety case).
  const support = await db.select({ r: s.impersonations, by: s.users.name }).from(s.impersonations).innerJoin(s.users, eq(s.users.id, s.impersonations.requestedBy))
    .where(and(eq(s.impersonations.targetUserId, ctx.user.id), isNotNull(s.impersonations.userNotifiedAt), isNull(s.impersonations.silentReason)))
    .orderBy(desc(s.impersonations.startedAt)).limit(20);

  return (
    <>{ctx.impersonation && <SupportBanner imp={ctx.impersonation} userName={ctx.user.name} />}
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div><h1 className="h1">My account</h1><p className="muted">{ctx.user.name} · {ctx.user.email}</p></div>
        {forced ? <form action={logout}><button className="btn-secondary btn-sm">Sign out</button></form> : <Link href="/start" className="btn-secondary btn-sm">Back to EDUCOM</Link>}
      </div>

      {forced && (
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          {ctx.mustChangePassword && <p><b>Choose a new password.</b> You signed in with a temporary one.</p>}
          {!ctx.mustChangePassword && ctx.needsMfaSetup && <p><b>Turn on two-step sign-in to continue.</b> It is required for your role.</p>}
        </div>
      )}

      {sanctions.length > 0 && (
        <div className="card space-y-1 text-sm">
          <h2 className="font-semibold">Notices on your account</h2>
          {sanctions.map((x) => <p key={x.id}><span className="badge">{STRIKES[x.level]}</span> {x.reason}{x.expiresAt ? ` (until ${x.expiresAt.toLocaleDateString("en-GB")})` : ""}</p>)}
        </div>
      )}

      <ActionForm action={changePassword} resetOnSuccess className="card space-y-3">
        <h2 className="font-semibold">Password</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><label className="label" htmlFor="current">Current password</label><input className="input" id="current" name="current" type="password" autoComplete="current-password" required /></div>
          <div><label className="label" htmlFor="next">New password</label><input className="input" id="next" name="next" type="password" autoComplete="new-password" minLength={10} required /></div>
          <div><label className="label" htmlFor="confirm">New password again</label><input className="input" id="confirm" name="confirm" type="password" autoComplete="new-password" required /></div>
        </div>
        <Submit>Change password</Submit>
      </ActionForm>

      {!ctx.mustChangePassword && (
        <section className="card space-y-3">
          <h2 className="font-semibold">Two-step sign-in</h2>
          {u?.twoFactorEnabled ? (<>
            <p className="text-sm">On. You have {tf?.codes.length ?? 0} unused backup codes.</p>
            {justOn && tf && (
              <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                <p className="font-medium">Save these one-time backup codes somewhere safe. Each opens your account once if you lose your phone. They stop showing here 10 minutes after setup.</p>
                <p className="mt-2 font-mono text-xs leading-6">{tf.codes.join("  ")}</p>
              </div>
            )}
            <div className="flex flex-wrap items-start gap-4">
              <ActionForm action={newRecoveryCodes} className="flex items-end gap-2">
                <div><label className="label" htmlFor="codes-pw">Password</label><input className="input w-40" id="codes-pw" name="password" type="password" autoComplete="current-password" required /></div>
                <Submit className="btn-secondary btn-sm">New backup codes</Submit>
              </ActionForm>
              <ActionForm action={disableMfa} className="flex items-end gap-2">
                <div><label className="label" htmlFor="off-pw">Password to turn off</label><input className="input w-40" id="off-pw" name="password" type="password" autoComplete="current-password" required /></div>
                <Submit className="btn-secondary btn-sm">Turn off</Submit>
              </ActionForm>
            </div>
          </>) : pending ? (
            <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
              <div className="rounded-lg border border-stone-200 bg-white" dangerouslySetInnerHTML={{ __html: qr! }} />
              <div className="space-y-2 text-sm">
                <p>1. In Google Authenticator, Microsoft Authenticator or Authy, add an account and scan this code.</p>
                <p className="muted">Can&apos;t scan? Type this key: <code className="break-all font-mono">{pending.match(/.{1,4}/g)!.join(" ")}</code></p>
                <ActionForm action={confirmMfa} className="space-y-2">
                  <label className="label" htmlFor="mfa-code">2. Type the 6-digit code it shows</label>
                  <div className="flex gap-2"><input className="input w-36 tracking-widest" id="mfa-code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required /><Submit>Turn on</Submit></div>
                </ActionForm>
                <ActionForm action={cancelMfaSetup}><Submit className="btn-secondary btn-sm">Cancel setup</Submit></ActionForm>
              </div>
            </div>
          ) : (<>
            <p className="text-sm">Use a code from an authenticator app (Google Authenticator, Microsoft Authenticator or Authy) each time you sign in, so a stolen password alone can&apos;t open your account. EDUCOM never sends sign-in codes by SMS or email.</p>
            <ActionForm action={startMfa} className="flex flex-wrap items-end gap-2">
              <div><label className="label" htmlFor="mfa-pw">Confirm your password</label><input className="input w-48" id="mfa-pw" name="password" type="password" autoComplete="current-password" required /></div>
              <Submit>Set up two-step sign-in</Submit>
            </ActionForm>
          </>)}
        </section>
      )}

      {support.length > 0 && (
        <section className="card space-y-2 text-sm" data-testid="support-history">
          <h2 className="font-semibold">EDUCOM support access to your account</h2>
          <p className="muted text-xs">Each time was approved by two EDUCOM staff and logged.</p>
          {support.map(({ r, by }) => <p key={r.id}>{when(r.startedAt)} to {when(r.endedAt)} · {by} · {r.reason}</p>)}
        </section>
      )}

      {!forced && (
        <section className="card space-y-3">
          <div className="flex items-center justify-between"><h2 className="font-semibold">Where you&apos;re signed in</h2>
            {sessions.length > 1 && <RowAction action={endSession} hidden={{ id: "others" }} label="Sign out everywhere else" />}</div>
          <table className="table"><thead><tr><th>Device</th><th>IP address</th><th>Signed in</th><th>Last active</th><th></th></tr></thead>
            <tbody>{sessions.map((x) => (
              <tr key={x.id}><td>{device(x.userAgent)}{x.id === ctx.sessionId && <span className="badge ml-2">This device</span>}</td><td>{x.ip ?? "—"}</td><td>{when(x.createdAt)}</td><td>{when(x.lastSeenAt)}</td>
                <td>{x.id !== ctx.sessionId && <RowAction action={endSession} hidden={{ id: x.id }} label="Sign out" />}</td></tr>
            ))}</tbody></table>
        </section>
      )}
    </main></>
  );
}
