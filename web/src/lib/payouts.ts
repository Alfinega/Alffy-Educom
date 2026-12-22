import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { audit } from "./audit";
import { emailLayout, escapeHtml, sendMail, teamInbox } from "./mail";
import { UserError } from "./errors";
import { notifyMany, schoolPeople } from "./notify-events";
import { providerFor, sandboxProvider, type CollectionProvider } from "./providers";
import { checkProblem, paymentsClearedIn, payoutBlocker, usableFromFor, type PayoutMethod } from "./payout-rules";

type Actor = { user: { id: string }; school: { id: string } | null; impersonation?: { id: string; by: { id: string } } | null };

/** The account payouts go to now (checked), and any account waiting for its check. */
export async function payoutAccountsOf(schoolId: string) {
  const rows = await db.select().from(s.payoutAccounts).where(and(eq(s.payoutAccounts.schoolId, schoolId), inArray(s.payoutAccounts.status, ["verified", "pending"])))
    .orderBy(desc(s.payoutAccounts.createdAt));
  return { current: rows.find((r) => r.status === "verified") ?? null, waiting: rows.find((r) => r.status === "pending") ?? null };
}

export async function payoutBlockerFor(schoolId: string, now = new Date()) {
  return payoutBlocker((await payoutAccountsOf(schoolId)).current, now);
}

/** A school admin asks EDUCOM to pay out to a new account. Every school admin is told, since a change of where money goes can be fraud. */
export async function requestPayoutAccount(ctx: Actor & { school: { id: string; name: string; email: string | null } }, v: { method: PayoutMethod; bankName: string | null; branch: string | null; accountName: string; accountNumber: string; registrationNo: string | null; tin: string | null }) {
  const { waiting } = await payoutAccountsOf(ctx.school.id);
  if (waiting) throw new UserError("An account is already waiting for EDUCOM's check. Cancel it first to ask for a different one.");
  const [a] = await db.insert(s.payoutAccounts).values({ schoolId: ctx.school.id, ...v, requestedBy: ctx.user.id }).returning();
  await audit(ctx, "payout.account.request", "payout_account", a.id, { method: v.method, accountName: v.accountName, last4: v.accountNumber.slice(-4) });
  const admins = await schoolPeople(ctx.school.id, ["institution_admin"]);
  await notifyMany(admins, { kind: "approval", title: "A new payout account was asked for", body: `Fee payouts for ${ctx.school.name} would go to ${v.accountName}, ending ${v.accountNumber.slice(-4)}, once EDUCOM checks it. If no one at the school asked for this, tell EDUCOM at once.`, href: "/fees/payout-account" }, { except: ctx.user.id });
  // The school's own email too: someone who took over an admin account may not control it. Best effort.
  if (ctx.school.email) {
    const line = `Someone asked EDUCOM to pay ${ctx.school.name}'s fee collections to a new account: ${v.accountName}, ending ${v.accountNumber.slice(-4)}. EDUCOM will call the school before it is used. If the school didn't ask for this, reply to this email at once.`;
    await sendMail({ to: ctx.school.email, subject: `New payout account asked for ${ctx.school.name}`, text: line, html: emailLayout("A new payout account was asked for", [escapeHtml(line)]), replyTo: teamInbox() || undefined })
      .catch((e) => console.error(JSON.stringify({ educom: "payout_mail_failed", error: String(e) })));
  }
  return a;
}

export async function cancelPayoutAccount(ctx: Actor & { school: { id: string } }, id: string) {
  const [a] = await db.update(s.payoutAccounts).set({ status: "rejected", rejectReason: "Cancelled by the school." })
    .where(and(eq(s.payoutAccounts.id, id), eq(s.payoutAccounts.schoolId, ctx.school.id), eq(s.payoutAccounts.status, "pending"))).returning();
  if (!a) throw new UserError("That account isn't waiting any more.");
  await audit(ctx, "payout.account.cancel", "payout_account", a.id, {});
}

/** EDUCOM staff record their identity check and approve the account, or turn it down. */
export async function checkPayoutAccount(ctx: Actor, v: { id: string; decision: "verify" | "reject"; registrationNo: string; tin: string; nameMatches: boolean; howConfirmed: string; reason: string | null }) {
  return db.transaction(async (tx) => {
    const a = await tx.query.payoutAccounts.findFirst({ where: and(eq(s.payoutAccounts.id, v.id), eq(s.payoutAccounts.status, "pending")) });
    if (!a) throw new UserError("That account was already decided.");
    const actor = { ...ctx, school: { id: a.schoolId } };
    if (v.decision === "reject") {
      if (!v.reason) throw new UserError("Say why the account is turned down; the school sees it.");
      await tx.update(s.payoutAccounts).set({ status: "rejected", rejectReason: v.reason, checkedBy: ctx.user.id, checkedAt: new Date() }).where(eq(s.payoutAccounts.id, a.id));
      await audit(actor, "payout.account.reject", "payout_account", a.id, { reason: v.reason }, tx);
      return { account: a, usableFrom: null };
    }
    const problem = checkProblem({ requestedBy: a.requestedBy, checkerId: ctx.user.id, nameMatches: v.nameMatches, howConfirmed: v.howConfirmed, registrationNo: v.registrationNo });
    if (problem) throw new UserError(problem);
    const prev = await tx.query.payoutAccounts.findFirst({ where: and(eq(s.payoutAccounts.schoolId, a.schoolId), eq(s.payoutAccounts.status, "verified")) });
    const hadBefore = !!prev || !!(await tx.query.payoutAccounts.findFirst({ where: and(eq(s.payoutAccounts.schoolId, a.schoolId), eq(s.payoutAccounts.status, "replaced")) }));
    const now = new Date();
    const usableFrom = usableFromFor(now, hadBefore);
    if (prev) await tx.update(s.payoutAccounts).set({ status: "replaced" }).where(eq(s.payoutAccounts.id, prev.id));
    await tx.update(s.payoutAccounts).set({ status: "verified", checkedBy: ctx.user.id, checkedAt: now, usableFrom,
      checks: { registrationNo: v.registrationNo.trim(), tin: v.tin.trim(), nameMatches: v.nameMatches, howConfirmed: v.howConfirmed.trim() } }).where(eq(s.payoutAccounts.id, a.id));
    await audit(actor, "payout.account.verify", "payout_account", a.id, { replaced: prev?.id ?? null, usableFrom: usableFrom.toISOString(), howConfirmed: v.howConfirmed.trim() }, tx);
    return { account: a, usableFrom };
  });
}

/* Country clearance. */
export async function clearanceRows() {
  return db.select().from(s.countryClearances).orderBy(s.countryClearances.country);
}
export async function clearedCountries() {
  const rows = await db.select({ c: s.countryClearances.country }).from(s.countryClearances).where(eq(s.countryClearances.paymentsCleared, true));
  return new Set(rows.map((r) => r.c));
}

/** The mobile money provider for a school: the real one only where the school's country is cleared for payments. */
export async function providerForSchool(method: "mtn_momo" | "airtel_money", country: string): Promise<CollectionProvider> {
  const p = providerFor(method);
  if (p.name === "sandbox") return p;
  return paymentsClearedIn(country, await clearedCountries()) ? p : sandboxProvider;
}

export async function setClearance(ctx: Actor, v: { country: string; paymentsCleared: boolean; route: string | null; reference: string | null; clearedOn: string | null; note: string | null }) {
  const before = await db.query.countryClearances.findFirst({ where: eq(s.countryClearances.country, v.country) });
  const value = { ...v, updatedBy: ctx.user.id, updatedAt: new Date() };
  await db.insert(s.countryClearances).values(value).onConflictDoUpdate({ target: s.countryClearances.country, set: value });
  await audit({ ...ctx, school: null }, "payments.clearance.update", "country_clearance", v.country, { before: before ?? null, after: v });
}
