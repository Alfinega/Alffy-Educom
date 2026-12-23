import type { Metadata } from "next";
import { count, desc, eq, inArray, and } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage, requireModule } from "@/lib/auth";
import { members } from "@/lib/people";
import { AUDIENCE_LABEL, STATE_LABEL, eligible, pollState, resultsVisible, tally } from "@/lib/voting";
import type { Role } from "@/lib/rbac";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { RowAction } from "@/components/quick-form";
import { BarList, TableView } from "@/components/charts";
import { cancelPoll, castVote, closePoll, createPoll } from "./actions";
import { getLoc, getT } from "@/lib/i18n";
import { fill } from "@/lib/i18n-dict";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Voting") };
}
const when = (d: Date, loc = "en-GB") => d.toLocaleString(loc, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });
const kampalaLocal = (ms: number) => new Date(ms + 3 * 3600_000).toISOString().slice(0, 16);
const STAFF: Role[] = ["institution_admin", "hod", "staff"];

export default async function Voting() {
  const { t } = await getT();
  const loc = await getLoc();
  const ctx = await requirePage("polls.vote", "polls.manage");
  requireModule(ctx, "voting");
  const sid = ctx.school.id;
  const manage = ctx.perms.has("polls.manage");
  const now = new Date();
  const nowMs = now.getTime();
  const all = await db.select().from(s.polls).where(eq(s.polls.schoolId, sid)).orderBy(desc(s.polls.closesAt)).limit(60);
  // Managers see every poll; everyone else sees the ones they are part of.
  const polls = manage ? all : all.filter((p) => eligible(p.audience, ctx.roles));
  const ids = polls.map((p) => p.id);
  const [options, voted, turnout, ballots, people] = await Promise.all([
    ids.length ? db.select().from(s.pollOptions).where(inArray(s.pollOptions.pollId, ids)).orderBy(s.pollOptions.sortOrder) : [],
    ids.length ? db.select({ id: s.pollVoters.pollId }).from(s.pollVoters).where(and(inArray(s.pollVoters.pollId, ids), eq(s.pollVoters.userId, ctx.user.id))) : [],
    ids.length ? db.select({ id: s.pollVoters.pollId, n: count() }).from(s.pollVoters).where(inArray(s.pollVoters.pollId, ids)).groupBy(s.pollVoters.pollId) : [],
    // Only ballots whose totals may be shown are read at all.
    (() => { const shown = polls.filter((p) => resultsVisible(p, now)).map((p) => p.id); return shown.length ? db.select({ pollId: s.pollVotes.pollId, optionId: s.pollVotes.optionId }).from(s.pollVotes).where(inArray(s.pollVotes.pollId, shown)) : []; })(),
    members(sid),
  ]);
  const roleCount = (aud: string) => [...people.values()].filter((m) => aud === "everyone" || (aud === "staff" ? STAFF.includes(m.role) : aud === "students" ? m.role === "student" : m.role === "parent")).length;
  const groups = { open: polls.filter((p) => pollState(p, now) === "open"), scheduled: polls.filter((p) => pollState(p, now) === "scheduled"), past: polls.filter((p) => ["closed", "cancelled"].includes(pollState(p, now))) };

  const card = (p: (typeof polls)[number]) => {
    const st = pollState(p, now);
    const opts = options.filter((o) => o.pollId === p.id);
    const hasVoted = voted.some((v) => v.id === p.id);
    const canVote = st === "open" && !hasVoted && ctx.perms.has("polls.vote") && eligible(p.audience, ctx.roles);
    const n = turnout.find((tv) => tv.id === p.id)?.n ?? 0;
    const eligibleN = roleCount(p.audience);
    const show = resultsVisible(p, now);
    const tv = show ? tally(opts, ballots.filter((b) => b.pollId === p.id)) : null;
    return (
      <article key={p.id} className="card space-y-4" data-testid="poll">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="mb-1 flex flex-wrap gap-1.5 text-xs">
              <span className="badge">{p.kind === "election" ? t("Election") : t("Poll")}</span>
              <span className={`badge ${st === "open" ? "bg-green-100 text-green-800" : ""}`}>{t(STATE_LABEL[st])}</span>
              <span className="badge">{t(AUDIENCE_LABEL[p.audience])}</span>
              {p.anonymous && <span className="badge">{t("Secret ballot")}</span>}
            </div>
            <h2 className="text-lg font-semibold">{p.title}</h2>
            {p.description && <p className="mt-1 whitespace-pre-line text-sm text-stone-600">{p.description}</p>}
          </div>
          <div className="text-xs text-stone-500 sm:text-right">
            {st === "scheduled" ? <>{t("Opens")}{" "}{when(p.opensAt, loc)}</> : st === "open" ? <>{t("Closes")}{" "}{when(p.closesAt, loc)}</> : st === "closed" ? <>{t("Closed")}{" "}{when(p.closesAt, loc)}</> : <>{t("Cancelled")}</>}
            <div className="tabular-nums">{fill(t("%s of %s voted"), n, eligibleN)}{eligibleN ? ` (${Math.round((n / eligibleN) * 100)}%)` : ""}</div>
          </div>
        </div>

        {canVote && (
          <ActionForm action={castVote} className="space-y-2">
            <input type="hidden" name="pollId" value={p.id} />
            <fieldset className="space-y-2">
              <legend className="sr-only">{t("Choose one")}</legend>
              {opts.map((o) => (
                <label key={o.id} className="flex cursor-pointer items-start gap-3 rounded-lg border border-stone-200 p-3 hover:border-brand-500 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50">
                  <input type="radio" name="optionId" value={o.id} required className="mt-1 accent-brand-600" />
                  <span><span className="font-medium">{o.label}</span>{o.detail && <span className="block text-sm text-stone-600">{o.detail}</span>}</span>
                </label>
              ))}
            </fieldset>
            <FormFieldError name="optionId" />
            <p className="text-xs text-stone-500">{p.anonymous ? t("Your choice is secret: the school can see that you voted, not who you voted for.") : t("This is an open vote: the people running it can see your choice.")}{" "}{t("Votes are final.")}</p>
            <Submit>{t("Cast my vote")}</Submit>
          </ActionForm>
        )}
        {hasVoted && <p className="rounded-lg bg-green-50 p-2 text-sm text-green-800">{t("You voted.")}{show ? "" : st === "open" ? t(" Results show when voting closes.") : ""}</p>}
        {!canVote && !hasVoted && st === "open" && !eligible(p.audience, ctx.roles) && <p className="muted">{t("Only")}{" "}{t(AUDIENCE_LABEL[p.audience]).toLowerCase()}{" "}{t("vote in this one.")}</p>}
        {st !== "open" && !show && st !== "cancelled" && (
          <ul className="space-y-1 text-sm">{opts.map((o) => <li key={o.id}>· <span className="font-medium">{o.label}</span>{o.detail && <span className="text-stone-600"> · {o.detail}</span>}</li>)}</ul>
        )}

        {tv && (
          <div>
            <h3 className="mb-2 text-sm font-semibold">{st === "closed" ? t("Result") : t("Live result")} · {tv.total === 1 ? t("1 vote") : fill(t("%s votes"), tv.total)}</h3>
            <BarList max={100} rows={tv.rows.map((r) => ({ label: `${r.label}${st === "closed" && r.winner ? (tv.rows.filter((x) => x.winner).length > 1 ? t(" · tie") : t(" · winner")) : ""}`, value: r.pct, display: `${r.votes} · ${r.pct}%`, strong: st === "closed" && r.winner, note: fill(t("%s of %s votes"), r.votes, tv.total) }))} />
            <TableView head={[t("Choice"), t("Votes"), t("Share")]} rows={tv.rows.map((r) => [r.label, r.votes, `${r.pct}%`])} />
          </div>
        )}

        {manage && (st === "open" || st === "scheduled") && (
          <div className="flex flex-wrap gap-2 border-t border-stone-100 pt-3">
            {st === "open" && <RowAction action={closePoll} hidden={{ pollId: p.id }} label={t("Close now")} />}
            <RowAction action={cancelPoll} hidden={{ pollId: p.id }} label={n ? t("Cancel vote") : t("Remove")} className="btn-secondary btn-sm text-red-700" />
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div><h1 className="h1">{t("Voting")}</h1><p className="muted">{t("Polls and elections for")}{" "}{ctx.school.name}{t(". One vote per person, and a vote can't be changed once cast.")}</p></div>

      {manage && (
        <details className="card" open={polls.length === 0}>
          <summary className="cursor-pointer font-semibold">{t("Start a poll or election")}</summary>
          <ActionForm action={createPoll} resetOnSuccess className="mt-4 grid gap-3 sm:grid-cols-2">
            <div><label className="label" htmlFor="kind">{t("Type")}</label>
              <select id="kind" name="kind" className="input"><option value="poll">{t("Poll (a question)")}</option><option value="election">{t("Election (candidates, always secret)")}</option></select></div>
            <div><label className="label" htmlFor="audience">{t("Who votes")}</label>
              <select id="audience" name="audience" className="input">{Object.entries(AUDIENCE_LABEL).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select></div>
            <div className="sm:col-span-2"><label className="label" htmlFor="title">{t("Question or post")}</label><input id="title" name="title" className="input" placeholder={t("e.g. Head prefect 2027, or Which day for sports day?")} required /><FormFieldError name="title" /></div>
            <div className="sm:col-span-2"><label className="label" htmlFor="description">{t("Details (optional)")}</label><textarea id="description" name="description" className="input min-h-16" /></div>
            <div className="sm:col-span-2"><label className="label" htmlFor="options">{t("Choices or candidates, one per line")}</label>
              <textarea id="options" name="options" className="input min-h-28" placeholder={"Aisha Nansubuga | Better library hours\nBrian Ssemwogerere | More clubs"} required />
              <p className="mt-1 text-xs text-stone-500">{fill(t("Add a short statement after a %s if you like."), "|")}</p><FormFieldError name="options" /></div>
            <div><label className="label" htmlFor="opensAt">{t("Opens (Kampala time)")}</label><input id="opensAt" name="opensAt" type="datetime-local" defaultValue={kampalaLocal(nowMs)} className="input" required /><FormFieldError name="opensAt" /></div>
            <div><label className="label" htmlFor="closesAt">{t("Closes")}</label><input id="closesAt" name="closesAt" type="datetime-local" defaultValue={kampalaLocal(nowMs + 3 * 86400_000)} className="input" required /><FormFieldError name="closesAt" /></div>
            <div><label className="label" htmlFor="showResults">{t("Results")}</label>
              <select id="showResults" name="showResults" className="input"><option value="after_close">{t("Hidden until it closes")}</option><option value="live">{t("Live while open")}</option></select></div>
            <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="anonymous" defaultChecked className="accent-brand-600" />{" "}{t("Secret ballot (polls)")}</label>
            <div className="sm:col-span-2"><Submit>{t("Set it up")}</Submit></div>
          </ActionForm>
        </details>
      )}

      {groups.open.length > 0 && <section className="space-y-4"><h2 className="h2">{t("Open now")}</h2>{groups.open.map((p) => card(p))}</section>}
      {groups.scheduled.length > 0 && <section className="space-y-4"><h2 className="h2">{t("Coming up")}</h2>{groups.scheduled.map((p) => card(p))}</section>}
      {groups.past.length > 0 && <section className="space-y-4"><h2 className="h2">{t("Finished")}</h2>{groups.past.map((p) => card(p))}</section>}
      {polls.length === 0 && !manage && <p className="card muted">{t("No polls or elections for you right now.")}</p>}
    </div>
  );
}
