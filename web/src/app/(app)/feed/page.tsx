import type { Metadata } from "next";
import { and, arrayContains, count, desc, eq, inArray, isNull, ne, or } from "drizzle-orm";
import Link from "next/link";
import { db, schema as s } from "@/db";
import { requirePage, requireModule } from "@/lib/auth";
import { members } from "@/lib/people";
import { ROLE_LABEL } from "@/lib/rbac";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { RowAction } from "@/components/quick-form";
import { Appeal } from "@/components/appeal";
import { addComment, createPost, deleteOwnPost, followUser, moderateItem, report, sharePost, toggleLike } from "./actions";
import { followingIds, shareInfo, trendingFor } from "@/lib/social";
import { normaliseTag } from "@/lib/social-rules";
import { AGE_LABEL, AGE_RATINGS } from "@/lib/moderation-rules";
import { myAppeals, viewerAge } from "@/lib/moderation-queue";
import { ratingsFor } from "@/lib/moderation-rules";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";
import { valueLabel } from "@/lib/i18n-format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Community") };
}
const when = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });

async function Report({ kind, id }: { kind: string; id: string }) {
  const { t } = await getT();
  return (
    <details className="inline-block text-xs"><summary className="cursor-pointer text-stone-500">{t("Report")}</summary>
      <ActionForm action={report} className="mt-1 flex gap-1"><input type="hidden" name="kind" value={kind} /><input type="hidden" name="targetId" value={id} />
        <input name="reason" aria-label={t("What's wrong")} placeholder={t("What's wrong?")} className="input py-1 text-xs" required /><Submit className="btn-secondary btn-sm">{t("Send")}</Submit></ActionForm>
    </details>
  );
}

export default async function Feed({ searchParams }: { searchParams: Promise<{ view?: string; tag?: string }> }) {
  const { t } = await getT();
  const sp = await searchParams;
  const ctx = await requirePage("feed.use", "feed.manage");
  requireModule(ctx, "feed");
  const manage = ctx.perms.has("feed.manage");
  const age = await viewerAge(ctx);
  const ratings = ratingsFor(age);
  // Students only get posts rated for their age; authors also see their own hidden posts so they can appeal.
  const visible = manage ? undefined : or(isNull(s.posts.hiddenAt), and(eq(s.posts.authorId, ctx.user.id), or(isNull(s.posts.hiddenBy), ne(s.posts.hiddenBy, ctx.user.id))));
  const tag = normaliseTag(sp.tag), followView = sp.view === "following";
  const [followed, trends] = await Promise.all([followingIds(ctx.user.id, ctx.school.id), trendingFor(ctx.school.id, age)]);
  const filter = and(followView ? inArray(s.posts.authorId, followed.concat("00000000-0000-0000-0000-000000000000")) : undefined, tag ? arrayContains(s.posts.tags, [tag]) : undefined);
  const posts = await db.select().from(s.posts).where(and(eq(s.posts.schoolId, ctx.school.id), inArray(s.posts.ageRating, ratings), visible, filter)).orderBy(desc(s.posts.createdAt)).limit(50);
  const ids = posts.map((p) => p.id);
  const share = await shareInfo(posts, age);
  const [cs, likes, mine, reports] = await Promise.all([
    ids.length ? db.select().from(s.comments).where(inArray(s.comments.postId, ids)).orderBy(s.comments.createdAt) : [],
    ids.length ? db.select({ id: s.reactions.postId, n: count() }).from(s.reactions).where(inArray(s.reactions.postId, ids)).groupBy(s.reactions.postId) : [],
    ids.length ? db.select({ id: s.reactions.postId }).from(s.reactions).where(and(inArray(s.reactions.postId, ids), eq(s.reactions.userId, ctx.user.id))) : [],
    manage ? db.select().from(s.contentReports).where(and(eq(s.contentReports.schoolId, ctx.school.id), isNull(s.contentReports.resolvedAt))).orderBy(desc(s.contentReports.createdAt)) : [],
  ]);
  const people = await members(ctx.school.id, [...new Set([...posts.map((p) => p.authorId), ...posts.flatMap((p) => { const o = share.original(p.sharedPostId); return o ? [o.authorId] : []; }), ...cs.map((c) => c.authorId), ...reports.map((r) => r.reporterId)])]);
  const who = (u: string) => { const p = people.get(u); return p ? `${p.name} · ${t(ROLE_LABEL[p.role])}` : "Former member"; };
  const can = ctx.perms.has("feed.use");
  const appeals = await myAppeals(ctx, [...posts.map((p) => p.id), ...cs.map((c) => c.id)]);
  const reportCount = (kind: string, id: string) => reports.filter((r) => r.kind === kind && r.targetId === id).length;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div><h1 className="h1">{t("Community")}</h1><p className="muted">{t("News and conversation for everyone at")}{" "}{ctx.school.name}{t(". Be kind: posts are checked by the content filter, and anyone can report something that isn't right.")}</p></div>
      {manage && reports.length > 0 && (
        <section className="card space-y-1 border-amber-300 text-sm">
          <h2 className="font-semibold">{t("Reports to review (")}{reports.length})</h2>
          {reports.slice(0, 5).map((r) => <p key={r.id}>{t(valueLabel(r.kind))} · “{r.reason}{t("” · by")}{" "}{who(r.reporterId)}</p>)}
          <Link href="/moderation" className="text-brand-700 underline">{t("Open the moderation queue")}</Link>
        </section>
      )}
      {can && (
        <ActionForm action={createPost} resetOnSuccess className="card space-y-2">
          <label className="label" htmlFor="body">{t("Share something with the school")}</label>
          <textarea id="body" name="body" className="input min-h-20" required /><FormFieldError name="body" />
          <div className="flex flex-wrap items-center gap-2"><label className="text-sm" htmlFor="ageRating">{t("Who can see it")}</label>
            <select id="ageRating" name="ageRating" className="input w-auto py-1 text-sm">{AGE_RATINGS.filter((r) => ratings.includes(r)).map((r) => <option key={r} value={r}>{t(AGE_LABEL[r])}</option>)}</select>
            <Submit>{t("Post")}</Submit></div>
        </ActionForm>
      )}
      <nav className="flex flex-wrap items-center gap-2 text-sm" aria-label={t("Which posts")}>
        <Link href="/feed" className={!followView && !tag ? "btn-primary btn-sm" : "btn-secondary btn-sm"}>{t("Everyone")}</Link>
        <Link href="/feed?view=following" className={followView ? "btn-primary btn-sm" : "btn-secondary btn-sm"}>{t("Following (")}{followed.length})</Link>
        {tag && <span className="badge">#{tag} <Link href={followView ? "/feed?view=following" : "/feed"} className="ml-1 underline" aria-label={t("Clear the topic")}>clear</Link></span>}
      </nav>
      {trends.length > 0 && (
        <section className="card space-y-2" aria-labelledby="trending">
          <h2 id="trending" className="font-semibold">{t("Trending this week")}</h2>
          <div className="flex flex-wrap gap-2 text-sm">{trends.map((tv) => <Link key={tv.tag} href={`/feed?tag=${tv.tag}`} className="badge" title={fill(t("%s people, %s posts"), tv.people, tv.posts)}>#{tv.tag} · {tv.people}</Link>)}</div>
          <p className="text-xs text-stone-500">{t("Add a topic to a post with a hashtag, like #sportsday. Topics are ranked by how many different people use them.")}</p>
        </section>
      )}
      {followView && !followed.length && <p className="card muted">{t("You aren't following anyone yet. Press Follow next to a name to see their posts here. Nobody is told who you follow.")}</p>}
      {posts.map((p) => {
        const n = likes.find((l) => l.id === p.id)?.n ?? 0, liked = mine.some((m) => m.id === p.id);
        const orig = share.original(p.sharedPostId), shares = share.shares.get(p.id) ?? 0, isFollowed = followed.includes(p.authorId);
        return (
          <article key={p.id} className={`card space-y-3 ${p.hiddenAt ? "opacity-60" : ""}`} data-testid="post">
            <div className="flex justify-between gap-2 text-xs text-stone-500"><span><span className="font-semibold text-stone-800">{who(p.authorId)}</span>{p.sharedPostId && t(" shared a post")}
              {can && p.authorId !== ctx.user.id && <RowAction action={followUser} hidden={{ userId: p.authorId, follow: isFollowed ? "0" : "1" }} label={isFollowed ? t("Following") : t("Follow")} className="ml-2 text-xs text-brand-700 underline" />}</span><span>{p.ageRating !== "all" && <span className="badge mr-2">{t(AGE_LABEL[p.ageRating as keyof typeof AGE_LABEL])}</span>}{when(p.createdAt)}</span></div>
            {p.hiddenAt && <p className="rounded bg-amber-50 p-1 text-xs text-amber-900">{t("Hidden:")}{" "}{p.hideReason}{reportCount("post", p.id) ? fill(t(" · %s reports"), reportCount("post", p.id)) : ""}</p>}
            {p.body && <p className="whitespace-pre-wrap text-sm">{p.body}</p>}
            {p.sharedPostId !== null && (orig
              ? <blockquote className="rounded border-l-4 border-stone-300 bg-stone-50 p-2 text-sm"><p className="text-xs font-semibold">{who(orig.authorId)} · {when(orig.createdAt)}</p><p className="whitespace-pre-wrap">{orig.body}</p></blockquote>
              : <p className="rounded bg-stone-50 p-2 text-xs text-stone-500">{t("The original post was removed.")}</p>)}
            {p.tags.length > 0 && <p className="flex flex-wrap gap-2 text-xs">{p.tags.map((tv) => <Link key={tv} href={`/feed?tag=${tv}`} className="text-brand-700 underline">#{tv}</Link>)}</p>}
            <div className="flex flex-wrap items-center gap-3">
              {can && !p.hiddenAt && <RowAction action={toggleLike} hidden={{ postId: p.id }} label={`${liked ? "♥" : "♡"} ${n}`} className="btn-secondary btn-sm" />}
              {!p.sharedPostId && shares > 0 && <span className="text-xs text-stone-500">{shares === 1 ? t("1 share") : fill(t("%s shares"), shares)}</span>}
              {can && !p.hiddenAt && (orig ?? (!p.sharedPostId ? p : null)) && (orig ?? p).authorId !== ctx.user.id && (
                <details className="inline-block text-xs"><summary className="cursor-pointer text-stone-500">{t("Share")}</summary>
                  <ActionForm action={sharePost} className="mt-1 flex flex-wrap gap-1"><input type="hidden" name="postId" value={p.id} />
                    <input name="note" aria-label={t("Add a note")} placeholder={t("Add a note (optional)")} className="input py-1 text-xs" maxLength={1000} />
                    <select name="ageRating" aria-label={t("Who can see the share")} className="input w-auto py-1 text-xs">{AGE_RATINGS.filter((r) => ratings.includes(r)).map((r) => <option key={r} value={r}>{t(AGE_LABEL[r])}</option>)}</select>
                    <Submit className="btn-secondary btn-sm">{t("Share")}</Submit></ActionForm>
                </details>
              )}
              {can && p.authorId !== ctx.user.id && !p.hiddenAt && <Report kind="post" id={p.id} />}
              {p.authorId === ctx.user.id && !p.hiddenAt && <RowAction action={deleteOwnPost} hidden={{ postId: p.id }} label={t("Delete")} />}
              {p.authorId === ctx.user.id && p.hiddenAt && p.hiddenBy !== ctx.user.id && <Appeal kind="post" id={p.id} status={appeals.get(`post:${p.id}`)} />}
              {manage && (p.hiddenAt ? <RowAction action={moderateItem} hidden={{ kind: "post", targetId: p.id, hide: "0" }} label={t("Restore")} />
                : <RowAction action={moderateItem} hidden={{ kind: "post", targetId: p.id, hide: "1", reason: t("Hidden by the school") }} label={t("Hide")} />)}
            </div>
            <div className="space-y-2 border-t pt-2">
              {cs.filter((c) => c.postId === p.id && (manage || !c.hiddenAt || c.authorId === ctx.user.id)).map((c) => (
                <div key={c.id} className={`text-sm ${c.hiddenAt ? "opacity-60" : ""}`}><span className="text-xs font-semibold">{who(c.authorId)}</span> <span className="whitespace-pre-wrap">{c.body}</span>
                  <span className="ml-2 inline-flex gap-2">{can && c.authorId !== ctx.user.id && !c.hiddenAt && <Report kind="comment" id={c.id} />}
                    {!manage && c.authorId === ctx.user.id && c.hiddenAt && <><span className="text-xs text-amber-800">{t("Hidden by the school")}</span><Appeal kind="comment" id={c.id} status={appeals.get(`comment:${c.id}`)} /></>}
                    {manage && <RowAction action={moderateItem} hidden={{ kind: "comment", targetId: c.id, hide: c.hiddenAt ? "0" : "1", reason: t("Hidden by the school") }} label={c.hiddenAt ? t("Restore") : t("Hide")} className="text-xs text-stone-500 underline" />}</span></div>
              ))}
              {can && !p.hiddenAt && (
                <ActionForm action={addComment} resetOnSuccess className="flex gap-2"><input type="hidden" name="postId" value={p.id} />
                  <input name="body" aria-label={t("Comment")} placeholder={t("Write a comment")} className="input py-1 text-sm" required /><Submit className="btn-secondary btn-sm">{t("Reply")}</Submit></ActionForm>
              )}
            </div>
          </article>
        );
      })}
      {!posts.length && !(followView && !followed.length) && <p className="card muted">{tag ? fill(t("No posts about #%s yet."), tag) : t("Nothing here yet. Start the conversation.")}</p>}
    </div>
  );
}
