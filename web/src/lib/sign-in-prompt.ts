import "server-only";
import { and, eq, gt } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { audit } from "./audit";
import { refuseInSupportSession, type Ctx } from "./auth";
import { UserError } from "./errors";
import { notify } from "./notifications";

/**
 * The answer to "Is it you trying to sign in?", given on a device where the person is already signed in.
 * `answer` is the number they tapped, or "deny". A wrong number blocks the sign-in, as Google does.
 */
export async function decidePrompt(ctx: Ctx, promptId: string, answer: number | "deny", via: "web" | "app") {
  refuseInSupportSession(ctx);
  const r = await db.query.signInPrompts.findFirst({
    where: and(eq(s.signInPrompts.id, promptId), eq(s.signInPrompts.userId, ctx.user.id), eq(s.signInPrompts.status, "pending"), gt(s.signInPrompts.expiresAt, new Date())),
  });
  if (!r) throw new UserError("This sign-in request has ended. If you're signing in, start again.");
  const approve = answer !== "deny" && answer === r.number;
  const [done] = await db.update(s.signInPrompts)
    .set({ status: approve ? "approved" : "denied", decidedAt: new Date(), decidedSessionId: ctx.sessionId })
    .where(and(eq(s.signInPrompts.id, r.id), eq(s.signInPrompts.status, "pending"))).returning();
  if (!done) throw new UserError("This sign-in request was already answered.");
  await db.update(s.notifications).set({ readAt: new Date() }).where(eq(s.notifications.promptId, r.id));
  await audit(ctx, approve ? "auth.prompt_approved" : "auth.prompt_denied", "user", ctx.user.id, { via, device: r.device, ip: r.ip, wrongNumber: answer !== "deny" && !approve });
  if (approve) return { ok: true as const, message: `Approved. ${r.device} is signing in now.` };
  if (answer === "deny") {
    await notify(ctx.user.id, {
      kind: "security", title: "You blocked a sign-in",
      body: `Someone with your password tried to sign in on ${r.device}${r.ip ? ` (${r.ip})` : ""}. Change your password now.`, href: "/account",
    });
    return { ok: false as const, message: "Sign-in blocked. Someone knows your password: change it now in My account." };
  }
  return { ok: false as const, message: "That wasn't the number on the other screen, so the sign-in was blocked. If it was you, start the sign-in again." };
}
