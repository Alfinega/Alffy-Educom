"use server";
import { revalidatePath } from "next/cache";
import { and, count, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { attempt } from "@/lib/action";
import { audit } from "@/lib/audit";
import { requirePerm } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { moderate } from "@/lib/moderation";
import { assertFeature } from "@/lib/safety";
import { eligible, parseOptions, pollState } from "@/lib/voting";
import type { FormState } from "@/components/action-form";
import { flag, readField } from "@/lib/form";

const kampala = (local: string) => new Date(`${local}:00+03:00`); // form gives Kampala wall-clock time
const done = () => revalidatePath("/voting");

async function managerCtx() {
  const ctx = await requirePerm("polls.manage");
  await assertFeature(ctx.school.id, "voting");
  return ctx;
}

async function pollOf(schoolId: string, fd: FormData) {
  const id = z.uuid().parse(fd.get("pollId"));
  const p = await db.query.polls.findFirst({ where: and(eq(s.polls.id, id), eq(s.polls.schoolId, schoolId)) });
  if (!p) throw new UserError("Poll not found");
  return p;
}

const PollInput = z.object({
  kind: z.enum(["poll", "election"]),
  title: z.string().trim().min(3, "Give it a title").max(160),
  description: z.string().trim().max(2000),
  audience: z.enum(["everyone", "staff", "students", "parents"]),
  opensAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Pick when it opens"),
  closesAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Pick when it closes"),
  showResults: z.enum(["live", "after_close"]),
  options: z.string().max(10_000),
});

export async function createPoll(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await managerCtx();
    const v = PollInput.parse(Object.fromEntries(fd));
    const opensAt = kampala(v.opensAt), closesAt = kampala(v.closesAt);
    if (closesAt <= opensAt) throw new UserError("It has to close after it opens.");
    if (closesAt.getTime() < Date.now()) throw new UserError("The closing time has already passed.");
    if (closesAt.getTime() - opensAt.getTime() > 90 * 86400_000) throw new UserError("Keep voting open for 90 days or less.");
    const opts = parseOptions(v.options);
    if (opts.length < 2) throw new UserError(v.kind === "election" ? "List at least two candidates, one per line." : "List at least two choices, one per line.");
    if (opts.length > 30) throw new UserError("30 choices at most.");
    // Children may read and vote, so contact details are always hidden.
    const mod = (t: string, what: string) => (t ? moderate(ctx, what, t, { minor: true }) : Promise.resolve(t));
    const title = await mod(v.title, "poll title");
    const description = await mod(v.description, "poll description");
    const cleanOpts = await Promise.all(opts.map(async (o) => ({ label: await mod(o.label, "poll choice"), detail: await mod(o.detail, "candidate statement") })));
    const anonymous = v.kind === "election" ? true : readField(fd, "anonymous", flag);
    const p = await db.transaction(async (tx) => {
      const [p] = await tx.insert(s.polls).values({
        schoolId: ctx.school.id, kind: v.kind, title, description, audience: v.audience, opensAt, closesAt, anonymous, showResults: v.showResults, createdBy: ctx.user.id,
      }).returning();
      await tx.insert(s.pollOptions).values(cleanOpts.map((o, i) => ({ pollId: p.id, label: o.label, detail: o.detail, sortOrder: i })));
      return p;
    });
    await audit(ctx, v.kind === "election" ? "election.create" : "poll.create", "poll", p.id, { audience: v.audience, anonymous });
    done();
    return v.kind === "election" ? "Election set up." : "Poll set up.";
  });
}

export async function castVote(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("polls.vote");
    await assertFeature(ctx.school.id, "voting");
    const p = await pollOf(ctx.school.id, fd);
    if (pollState(p) !== "open") throw new UserError("Voting isn't open for this one.");
    if (!eligible(p.audience, ctx.roles)) throw new UserError("This vote isn't open to you.");
    const optionId = z.uuid({ message: "Pick one" }).parse(fd.get("optionId"));
    const opt = await db.query.pollOptions.findFirst({ where: and(eq(s.pollOptions.id, optionId), eq(s.pollOptions.pollId, p.id)) });
    if (!opt) throw new UserError("Pick one of the choices");
    await db.transaction(async (tx) => {
      const ins = await tx.insert(s.pollVoters).values({ pollId: p.id, userId: ctx.user.id }).onConflictDoNothing().returning();
      if (!ins.length) throw new UserError("You've already voted. Votes are final.");
      await tx.insert(s.pollVotes).values({ pollId: p.id, optionId: opt.id, voterId: p.anonymous ? null : ctx.user.id });
    });
    // The audit row says who voted, never what they chose.
    await audit(ctx, "poll.vote", "poll", p.id);
    done();
    return "Vote counted. Thank you.";
  });
}

export async function closePoll(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await managerCtx();
    const p = await pollOf(ctx.school.id, fd);
    if (pollState(p) !== "open") throw new UserError("Only an open vote can be closed early.");
    await db.update(s.polls).set({ closesAt: new Date() }).where(eq(s.polls.id, p.id));
    await audit(ctx, "poll.close", "poll", p.id);
    done();
    return "Closed. Results are now showing.";
  });
}

export async function cancelPoll(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await managerCtx();
    const p = await pollOf(ctx.school.id, fd);
    const st = pollState(p);
    if (st === "closed" || st === "cancelled") throw new UserError("That one has already finished.");
    const [{ n }] = await db.select({ n: count() }).from(s.pollVoters).where(eq(s.pollVoters.pollId, p.id));
    if (n === 0) {
      await db.delete(s.polls).where(eq(s.polls.id, p.id));
      await audit(ctx, "poll.delete", "poll", p.id);
      done();
      return "Removed. Nobody had voted yet.";
    }
    await db.update(s.polls).set({ cancelledAt: new Date() }).where(eq(s.polls.id, p.id));
    await audit(ctx, "poll.cancel", "poll", p.id, { votes: n });
    done();
    return "Cancelled. Ballots are kept for the record but no result is shown.";
  });
}
