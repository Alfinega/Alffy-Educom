import "server-only";
import { fill } from "./i18n-dict";
import { tForUser } from "./i18n";
import { createHash, randomBytes } from "node:crypto";
import type { GenericEndpointContext } from "@better-auth/core";
import { and, eq, gt, inArray, isNull, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { deviceName, notify } from "./notifications";
import { underLimit } from "./email-sign-in";
import { AUTO_BLOCK_FAILS, AUTO_BLOCK_HOURS, AUTO_BLOCK_WINDOW_MIN, clientIp, impossibleTravel, ipInCidr, placeFrom } from "./login-defence-rules";
import { isPlaceholderEmail } from "./student-login-rules";
import { emailLayout, escapeHtml, sendMail } from "./mail";

/* Answering attacks on sign-in (C-EDU-054): blocked network ranges (by EDUCOM staff, or for an hour after many failures
   from one address), recognising a person's devices, and spotting sign-ins from places too far apart to travel between. */

type Hdrs = { get(name: string): string | null };
export const headersOf = (ctx: GenericEndpointContext | null | undefined): Hdrs | null => (ctx?.request?.headers ?? ctx?.headers ?? null) as Hdrs | null;
export const ipOf = (ctx: GenericEndpointContext | null | undefined) => clientIp(headersOf(ctx)?.get("x-forwarded-for")) ?? clientIp(headersOf(ctx)?.get("x-real-ip"));

const activeBlocks = () => db.select().from(s.ipBlocks).where(and(isNull(s.ipBlocks.liftedAt), or(isNull(s.ipBlocks.expiresAt), gt(s.ipBlocks.expiresAt, new Date()))));

/** The message to show when this address may not sign in now, or null. */
export async function ipBlockedReason(ip: string | null): Promise<string | null> {
  if (!ip) return null;
  const hit = (await activeBlocks()).find((b) => ipInCidr(ip, b.cidr));
  if (!hit) return null;
  return hit.auto ? "Too many failed sign-ins from your network. Try again in an hour." : "Signing in from your network is blocked. If you think this is a mistake, contact your school or EDUCOM support.";
}

const staffIds = async () => (await db.select({ id: s.users.id }).from(s.users).where(and(inArray(s.users.systemRole, ["system_master", "system_admin"]), isNull(s.users.deletedAt)))).map((u) => u.id);

/** Counts a failed sign-in from this address; many in a short time block it for an hour and tell EDUCOM staff. */
export async function noteFailedSignIn(ip: string | null) {
  if (!ip) return;
  if (await underLimit(`fail:ip:${ip}`, AUTO_BLOCK_FAILS, AUTO_BLOCK_WINDOW_MIN * 60)) return;
  if (await ipBlockedReason(ip)) return;
  const cidr = ip.includes(":") ? `${ip}/128` : `${ip}/32`;
  await db.insert(s.ipBlocks).values({ cidr, reason: `${AUTO_BLOCK_FAILS}+ failed sign-ins in ${AUTO_BLOCK_WINDOW_MIN} minutes`, auto: true, expiresAt: new Date(Date.now() + AUTO_BLOCK_HOURS * 3_600_000) });
  await db.insert(s.auditLogs).values({ action: "auth.ip_auto_blocked", entity: "ip", entityId: null, meta: { ip, hours: AUTO_BLOCK_HOURS } });
  for (const id of await staffIds()) await notify(id, { kind: "security", title: `Network address ${ip} blocked for an hour`, body: `${AUTO_BLOCK_FAILS} or more failed sign-ins from it in ${AUTO_BLOCK_WINDOW_MIN} minutes, across accounts.`, href: "/platform/security" });
}

const hash = (v: string) => createHash("sha256").update(v).digest("hex");
const DEVICE_COOKIE = "device";

/**
 * After a real sign-in (not a support session): recognises the device by a long-lived cookie, checks the distance from the
 * last sign-in, records where this one came from, and tells the person only when something is new or odd.
 */
export async function afterSignIn(userId: string, ctx: GenericEndpointContext | null, ua: string | null, ip: string | null) {
  const u = await db.query.users.findFirst({ where: eq(s.users.id, userId) });
  if (!u) return;
  const h = headersOf(ctx);
  const place = h ? placeFrom(h) : null;
  const where = place ? [place.city, place.country].filter(Boolean).join(", ") : null;

  // The device: a random id in a signed cookie kept for a year; only its hash is stored.
  let isNewDevice = false;
  if (ctx) {
    const cookie = ctx.context.createAuthCookie(DEVICE_COOKIE, { maxAge: 365 * 24 * 3600 });
    let id = await ctx.getSignedCookie(cookie.name, ctx.context.secret).catch(() => null);
    if (!id) { id = randomBytes(24).toString("base64url"); await ctx.setSignedCookie(cookie.name, id, ctx.context.secret, cookie.attributes); }
    const deviceHash = hash(id);
    const [row] = await db.insert(s.userDevices).values({ userId, deviceHash, name: deviceName(ua), country: place?.country ?? null, city: place?.city ?? null })
      .onConflictDoNothing().returning({ id: s.userDevices.id });
    isNewDevice = !!row;
    if (!row) await db.update(s.userDevices).set({ lastSeenAt: new Date(), name: deviceName(ua), ...(place ? { country: place.country ?? null, city: place.city ?? null } : {}) })
      .where(and(eq(s.userDevices.userId, userId), eq(s.userDevices.deviceHash, deviceHash)));
  }

  const prev = u.lastLoginLat != null && u.lastLoginLon != null && u.lastLoginAt ? { lat: u.lastLoginLat, lon: u.lastLoginLon, at: u.lastLoginAt, country: u.lastLoginCountry, city: u.lastLoginCity } : null;
  const travel = place ? impossibleTravel(prev, place) : null;
  const newCountry = !!(place?.country && u.lastLoginCountry && place.country !== u.lastLoginCountry);
  if (place) await db.update(s.users).set({ lastLoginLat: place.lat, lastLoginLon: place.lon, lastLoginCountry: place.country ?? null, lastLoginCity: place.city ?? null }).where(eq(s.users.id, userId));

  if (travel) {
    const from = [prev?.city, prev?.country].filter(Boolean).join(", ") || "the last place";
    await db.insert(s.auditLogs).values({ userId, action: "auth.impossible_travel", entity: "user", entityId: userId, meta: { from, to: where, ...travel, ip } });
    await notify(userId, { kind: "security", title: "Sign-in from a far-away place", body: `${where ?? "Somewhere new"}, ${travel.km} km from your sign-in in ${from} ${travel.hours} hours earlier. If this wasn't you, change your password and sign out everywhere.`, href: "/account" });
    for (const id of await staffIds()) await notify(id, { kind: "security", title: `Impossible travel: ${u.name}`, body: `${from} to ${where ?? "unknown"}: ${travel.km} km in ${travel.hours} h.`, href: "/platform/security" });
    if (!isPlaceholderEmail(u.email)) {
      const { t, dir } = await tForUser(userId);
      const place = where ?? t("a new place");
      await sendMail({ to: u.email, subject: t("A sign-in to your EDUCOM account from far away"),
        text: fill(t("Someone signed in to your EDUCOM account from %s, %s km from your previous sign-in %s hours earlier. If this wasn't you, change your password at %s and sign out everywhere."), place, travel.km, travel.hours, "https://educom.alfinega.com/account"),
        html: emailLayout(escapeHtml(t("A sign-in from far away")), [fill(escapeHtml(t("Someone signed in to your EDUCOM account from %s, %s km from your previous sign-in %s hours earlier.")), `<b>${escapeHtml(place)}</b>`, travel.km, travel.hours), escapeHtml(t("If this wasn't you, change your password on your account page and sign out everywhere."))], undefined, { dir }) }).catch(() => null);
    }
  } else if (isNewDevice || newCountry) {
    await notify(userId, { kind: "new_sign_in", title: `New sign-in: ${deviceName(ua)}`, body: `${[where, ip].filter(Boolean).join(" · ")}${where || ip ? " · " : ""}If this wasn't you, change your password and end that session.`, href: "/account" });
  }
  return { isNewDevice, travel };
}

export const devicesOf = (userId: string) => db.select().from(s.userDevices).where(eq(s.userDevices.userId, userId));

/** Every use of a break-glass account alerts all EDUCOM staff and the owners, in the app and by email (C-EDU-055). */
export async function breakGlassUsed(u: { id: string; name: string; email: string }, ip: string | null) {
  await db.insert(s.auditLogs).values({ userId: u.id, action: "auth.break_glass_used", entity: "user", entityId: u.id, meta: { ip } });
  const staff = await db.select({ id: s.users.id, email: s.users.email }).from(s.users).where(and(inArray(s.users.systemRole, ["system_master", "system_admin"]), isNull(s.users.deletedAt)));
  for (const x of staff) if (x.id !== u.id) await notify(x.id, { kind: "security", title: "Break-glass account used", body: `${u.name} signed in${ip ? ` from ${ip}` : ""}. The session ends within an hour. If nobody expected this, close the window (BREAK_GLASS_UNTIL) now.`, href: "/platform/safety" });
  const to = [...new Set([...(process.env.EDUCOM_OWNER_EMAILS ?? "").split(","), ...staff.map((x) => x.email)].map((e) => e.trim()).filter((e) => e.includes("@") && e !== u.email))];
  if (to.length) await sendMail({ to: to.join(", "), subject: "EDUCOM break-glass account used", text: `${u.name} (${u.email}) signed in with the break-glass account${ip ? ` from ${ip}` : ""} at ${new Date().toISOString()}. The session ends within an hour.`,
    html: emailLayout("Break-glass account used", [`${escapeHtml(u.name)} (${escapeHtml(u.email)}) signed in with the break-glass account${ip ? ` from ${escapeHtml(ip)}` : ""}.`, "The session ends within an hour. If nobody expected this, close the break-glass window now."]) }).catch(() => null);
}
