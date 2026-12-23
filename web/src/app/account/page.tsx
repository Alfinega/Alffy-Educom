import type { Metadata } from "next";
import Link from "next/link";
import QRCode from "qrcode";
import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireCtx } from "@/lib/auth";
import { ensurePendingTwoFactor, twoFactorState } from "@/lib/two-factor";
import { CopyButton } from "@/components/copy-button";
import { ActionForm, Submit } from "@/components/action-form";
import { RowAction } from "@/components/quick-form";
import { STRIKES } from "@/lib/rbac";
import { activeSanctions } from "@/lib/safety";
import { cancelMfaSetup, changePassword, confirmMfa, disableMfa, endSession, newMfaKey, newRecoveryCodes, saveNoticeSettings, startMfa } from "./actions";
import { NOTICE_TOPICS, cleanMuted } from "@/lib/notice-topics";
import { logout } from "../login/actions";
import { SupportBanner } from "@/components/support-banner";
import { listPasskeys } from "@/lib/passkeys";
import { devicesOf } from "@/lib/login-defence";
import { signInName } from "@/lib/student-login-rules";
import { removePasskey } from "./passkey-actions";
import { PasskeyAdd } from "./passkey-add";
import { saveChatPrivacy, testPush } from "./presence-actions";
import { PushToggle } from "./push-toggle";
import { presenceOf } from "@/lib/presence";
import { vapidPublicKey } from "@/lib/push";
import { cookies } from "next/headers";
import { LanguagePicker } from "@/components/language-picker";
import { getT, userLanguage } from "@/lib/i18n";
import { LANG_COOKIE } from "@/lib/i18n-dict";

export const metadata: Metadata = { title: "My account" };

const when = (d: Date | null) => d ? d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" }) : "—";
const device = (ua: string | null) => !ua ? "Unknown device" : /iPhone|Android|Mobile/i.test(ua) ? "Phone" : /Windows/.test(ua) ? "Windows computer" : /Mac OS/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux computer" : "Browser";

const withinTenMinutes = (d: Date) => Date.now() - d.getTime() < 10 * 60_000;

export default async function Account() {
  const ctx = await requireCtx();
  const forced = !ctx.impersonation && (ctx.mustChangePassword || ctx.needsMfaSetup);
  const muted = cleanMuted((await db.query.users.findFirst({ where: eq(s.users.id, ctx.user.id), columns: { mutedTopics: true } }))?.mutedTopics);
  // Required for this role and not set up yet: start setup now so the QR code and key show straight away.
  if (!ctx.impersonation && !ctx.mustChangePassword && ctx.needsMfaSetup) await ensurePendingTwoFactor(ctx.user.id);
  const [pres, pushDevices] = await Promise.all([
    presenceOf([ctx.user.id]).then((m) => m.get(ctx.user.id)),
    db.select({ device: s.pushSubscriptions.device }).from(s.pushSubscriptions).where(eq(s.pushSubscriptions.userId, ctx.user.id)),
  ]);
  const [u, sessions, sanctions, tf, keys, devices] = await Promise.all([
    db.query.users.findFirst({ where: eq(s.users.id, ctx.user.id) }),
    db.select().from(s.sessions).where(and(eq(s.sessions.userId, ctx.user.id), isNull(s.sessions.impersonatedBy))).orderBy(desc(s.sessions.lastSeenAt)),
    activeSanctions(ctx.user.id),
    twoFactorState(ctx.user.id, ctx.user.email).catch(() => null),
    listPasskeys(ctx.user.id),
    devicesOf(ctx.user.id),
  ]);
  const pending = tf && !u?.twoFactorEnabled ? tf.key : null;
  // Better Auth stamps updatedAt when two-step turns on; show the backup codes for the first 10 minutes only.
  const justOn = !!u?.twoFactorEnabled && withinTenMinutes(u.updatedAt);
  const qr = pending ? await QRCode.toString(tf!.uri, { type: "svg", margin: 1, width: 200 }) : null;
  // Support sign-ins the user has been told about (not those held back for a legal hold or child-safety case).
  const support = await db.select({ r: s.impersonations, by: s.users.name }).from(s.impersonations).innerJoin(s.users, eq(s.users.id, s.impersonations.requestedBy))
    .where(and(eq(s.impersonations.targetUserId, ctx.user.id), isNotNull(s.impersonations.userNotifiedAt), isNull(s.impersonations.silentReason)))
    .orderBy(desc(s.impersonations.startedAt)).limit(20);

  const { t, locale } = await getT();
  const savedLang = await userLanguage(ctx.user.id), hasLangCookie = !!(await cookies()).get(LANG_COOKIE)?.value;
  return (
    <>{ctx.impersonation && <SupportBanner imp={ctx.impersonation} userName={ctx.user.name} />}
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div><h1 className="h1">My account</h1><p className="muted">{ctx.user.name} · {u ? signInName(u) : ctx.user.email}</p></div>
        <div className="flex items-center gap-2"><LanguagePicker locale={locale} saved={savedLang} hasCookie={hasLangCookie} signedIn label={t("Language")} />
        {forced ? <form action={logout}><button className="btn-secondary btn-sm">Sign out</button></form> : <Link href="/start" className="btn-secondary btn-sm">Back to EDUCOM</Link>}</div>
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

      {!(forced && !ctx.mustChangePassword) && <ActionForm action={changePassword} resetOnSuccess className="card space-y-3">
        <h2 className="font-semibold">Password</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><label className="label" htmlFor="current">Current password</label><input className="input" id="current" name="current" type="password" autoComplete="current-password" required /></div>
          <div><label className="label" htmlFor="next">New password</label><input className="input" id="next" name="next" type="password" autoComplete="new-password" minLength={12} required /></div>
          <div><label className="label" htmlFor="confirm">New password again</label><input className="input" id="confirm" name="confirm" type="password" autoComplete="new-password" required /></div>
        </div>
        <Submit>Change password</Submit>
      </ActionForm>}

      {!forced && (
        <ActionForm action={saveNoticeSettings} className="card space-y-3">
          <h2 className="font-semibold">Notifications</h2>
          <p className="text-sm text-stone-500">Choose which school notices you get in EDUCOM. Notices about your account&apos;s safety and things waiting for your approval always arrive.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {NOTICE_TOPICS.map((t) => (
              <label key={t.key} className="flex items-center gap-2 text-sm"><input type="checkbox" name={`topic-${t.key}`} defaultChecked={!muted.includes(t.key)} /> {t.label}</label>
            ))}
          </div>
          <Submit className="btn-secondary">Save notification settings</Submit>
        </ActionForm>
      )}

      {!forced && !ctx.impersonation && (
        <section className="card space-y-4" data-testid="presence-settings">
          <div className="space-y-2"><h2 className="font-semibold">Push notifications</h2>
            <PushToggle publicKey={vapidPublicKey()} />
            {pushDevices.length > 0 && <p className="text-xs text-stone-500">On {pushDevices.length} device{pushDevices.length === 1 ? "" : "s"}: {pushDevices.map((d) => d.device ?? "a browser").join(", ")}.</p>}
            {pushDevices.length > 0 && <ActionForm action={testPush}><Submit className="btn-secondary btn-sm">Send a test</Submit></ActionForm>}
          </div>
          <ActionForm action={saveChatPrivacy} className="space-y-2">
            <h2 className="font-semibold">Chat privacy</h2>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="showOnline" value="1" defaultChecked={pres?.showOnline ?? true} /> Show people in my chats when I&apos;m online</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="readReceipts" value="1" defaultChecked={pres?.readReceipts ?? true} /> Show people in my chats when I&apos;ve read their messages</label>
            <p className="text-xs text-stone-500">If you turn one off, you won&apos;t see it for others either.</p>
            <Submit className="btn-secondary btn-sm">Save chat privacy</Submit>
          </ActionForm>
        </section>
      )}

      {!ctx.mustChangePassword && (
        <section className="card space-y-3">
          <h2 className="font-semibold">Two-step sign-in</h2>
          {u?.twoFactorEnabled ? (<>
            <p className="text-sm">On. You have {tf?.codes.length ?? 0} unused backup codes.</p>
            {justOn && tf && (
              <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                <p className="font-medium">Save these one-time backup codes somewhere safe. Each opens your account once if you lose your phone. They stop showing here 10 minutes after setup.</p>
                <p data-testid="backup-codes" className="mt-2 font-mono text-sm leading-7">{tf.codes.join("  ")}</p>
                <div className="mt-2 flex gap-2"><CopyButton text={tf.codes.join("\n")} label="Copy backup codes" /><a href="/start" className="btn btn-sm">I&apos;ve saved them, continue</a></div>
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
            <div className="space-y-4">
              <ol className="space-y-4 text-sm">
                <li>
                  <p className="font-medium">1. Add EDUCOM to your authenticator app</p>
                  <p className="muted">Open Google Authenticator, Microsoft Authenticator or Authy, tap add (+), and scan this QR code.</p>
                  <div className="mt-2 flex flex-wrap items-start gap-4">
                    <div className="w-[200px] rounded-lg border border-stone-200 bg-white p-1" aria-label="QR code for your authenticator app" dangerouslySetInnerHTML={{ __html: qr! }} />
                    <div className="min-w-0 flex-1 space-y-2">
                      <p className="muted">Can&apos;t scan it? Choose &quot;enter a setup key&quot; in the app and type this key, with time-based codes:</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <code data-testid="totp-key" className="select-all break-all rounded bg-stone-100 px-2 py-1 font-mono text-base tracking-wider">{pending.match(/.{1,4}/g)!.join(" ")}</code>
                        <CopyButton text={pending} label="Copy key" />
                      </div>
                      <p className="muted text-xs">Account: {ctx.user.email} · Issuer: EDUCOM</p>
                      <a href={tf!.uri} className="text-xs underline sm:hidden">On this phone? Open it in your authenticator app</a>
                    </div>
                  </div>
                </li>
                <li>
                  <p className="font-medium">2. Type the 6-digit code the app now shows for EDUCOM</p>
                  <ActionForm action={confirmMfa} className="mt-2 flex flex-wrap items-end gap-2">
                    <div><label className="label" htmlFor="mfa-code">Code</label><input className="input w-36 text-center tracking-widest" id="mfa-code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required /></div>
                    {!ctx.needsMfaSetup && <div><label className="label" htmlFor="mfa-pw">Your password</label><input className="input w-44" id="mfa-pw" name="password" type="password" autoComplete="current-password" required /></div>}
                    <Submit>Confirm and turn on</Submit>
                  </ActionForm>
                </li>
                <li className="muted">3. You&apos;ll then get 10 backup codes to keep somewhere safe.</li>
              </ol>
              <div className="flex flex-wrap gap-2">
                <ActionForm action={newMfaKey}><Submit className="btn-secondary btn-sm">Get a new key</Submit></ActionForm>
                {!ctx.needsMfaSetup && <ActionForm action={cancelMfaSetup}><Submit className="btn-secondary btn-sm">Cancel setup</Submit></ActionForm>}
              </div>
            </div>
          ) : (<>
            <p className="text-sm">Use a code from an authenticator app (Google Authenticator, Microsoft Authenticator or Authy) each time you sign in, so a stolen password alone can&apos;t open your account. EDUCOM never sends sign-in codes by SMS or email.</p>
            <ActionForm action={startMfa}><Submit>Set up two-step sign-in</Submit></ActionForm>
          </>)}
        </section>
      )}

      {!forced && (
        <section className="card space-y-3" data-testid="passkeys">
          <div><h2 className="font-semibold">Passkeys</h2>
            <p className="muted text-sm">Sign in with this phone&apos;s or computer&apos;s fingerprint, face or PIN instead of your password. A passkey counts as two-step sign-in, and it only works on EDUCOM&apos;s own site, so it can&apos;t be phished.</p></div>
          {keys.length > 0 && (
            <table className="table"><thead><tr><th>Name</th><th>Added</th><th>Last used</th><th></th></tr></thead>
              <tbody>{keys.map((k) => (
                <tr key={k.id}><td>{k.name || "Passkey"}{k.backedUp && <span className="badge ml-2">Synced</span>}</td><td>{when(k.createdAt)}</td><td>{when(k.lastUsedAt)}</td>
                  <td>{!ctx.impersonation && <RowAction action={removePasskey} hidden={{ id: k.id }} label="Remove" />}</td></tr>
              ))}</tbody></table>
          )}
          {ctx.impersonation ? <p className="muted text-xs">Passkeys can&apos;t be added or removed during a support session.</p> : <PasskeyAdd />}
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
          {devices.length > 0 && <p className="muted text-xs">Devices you have signed in from: {devices.sort((a, b) => b.lastSeenAt.getTime() - a.lastSeenAt.getTime()).slice(0, 8).map((d) => `${d.name ?? "Device"}${d.city || d.country ? ` (${[d.city, d.country].filter(Boolean).join(", ")})` : ""}`).join(" · ")}. You&apos;re told when a new one signs in.</p>}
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
