import type { Metadata } from "next";
import Link from "next/link";
import QRCode from "qrcode";
import { desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireCtx } from "@/lib/auth";
import { otpauthUri, unseal } from "@/lib/totp";
import { ActionForm, Submit } from "@/components/action-form";
import { RowAction } from "@/components/quick-form";
import { STRIKES } from "@/lib/rbac";
import { activeSanctions } from "@/lib/safety";
import { changePassword, confirmMfa, disableMfa, endSession, newRecoveryCodes, startMfa } from "./actions";
import { logout } from "../login/actions";

export const metadata: Metadata = { title: "My account" };

const when = (d: Date | null) => d ? d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" }) : "—";
const device = (ua: string | null) => !ua ? "Unknown device" : /iPhone|Android|Mobile/i.test(ua) ? "Phone" : /Windows/.test(ua) ? "Windows computer" : /Mac OS/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux computer" : "Browser";

export default async function Account() {
  const ctx = await requireCtx();
  const [u, sessions, sanctions] = await Promise.all([
    db.query.users.findFirst({ where: eq(s.users.id, ctx.user.id) }),
    db.select().from(s.sessions).where(eq(s.sessions.userId, ctx.user.id)).orderBy(desc(s.sessions.lastSeenAt)),
    activeSanctions(ctx.user.id),
  ]);
  const pending = u?.mfaSecret && !u.mfaEnabledAt ? unseal(u.mfaSecret) : null;
  const qr = pending ? await QRCode.toString(otpauthUri(pending, u!.email), { type: "svg", margin: 1, width: 180 }) : null;
  const forced = ctx.mustChangePassword || ctx.needsMfaSetup;

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div><h1 className="h1">My account</h1><p className="muted">{ctx.user.name} · {ctx.user.email}</p></div>
        {forced ? <form action={logout}><button className="btn-secondary btn-sm">Sign out</button></form> : <Link href="/" className="btn-secondary btn-sm">Back to EDUCOM</Link>}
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
          {u?.mfaEnabledAt ? (<>
            <p className="text-sm">On since {when(u.mfaEnabledAt)}. You have {u.mfaRecovery.length} unused recovery codes.</p>
            <div className="flex flex-wrap items-start gap-4">
              <ActionForm action={newRecoveryCodes}><Submit className="btn-secondary btn-sm">New recovery codes</Submit></ActionForm>
              <ActionForm action={disableMfa} className="flex items-end gap-2">
                <div><label className="label" htmlFor="off-code">Code to turn off</label><input className="input w-32" id="off-code" name="code" inputMode="numeric" required /></div>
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
              </div>
            </div>
          ) : (<>
            <p className="text-sm">Ask for a code from your phone each time you sign in, so a stolen password alone can&apos;t open your account.</p>
            <ActionForm action={startMfa}><Submit>Set up two-step sign-in</Submit></ActionForm>
          </>)}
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
    </main>
  );
}
