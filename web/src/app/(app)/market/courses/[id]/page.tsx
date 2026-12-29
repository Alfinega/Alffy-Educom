import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage, requireModule } from "@/lib/auth";
import { formatUGX } from "@/lib/money";
import { idParam } from "@/lib/ids";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { RowAction } from "@/components/quick-form";
import { childrenIn, courseProgress, courseView } from "@/lib/courses";
import { myStudents } from "@/lib/queries";
import { MODE_LABEL, percentDone, type Mode } from "@/lib/course-rules";
import { addLesson, enrolClass, joinCourse, setCourseStatus, tickLesson } from "../actions";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";
import { dateLocale, valueLabel } from "@/lib/i18n-format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Course") };
}
const when = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });

export default async function Course({ params }: PageProps<"/market/courses/[id]">) {
  const { t, locale } = await getT();
  const ctx = await requirePage("market.use", "market.manage");
  requireModule(ctx, "marketplace");
  const v = await courseView(ctx, idParam((await params).id));
  if (!v) notFound();
  const { course: c, isCreator, manage, enrolment, lessons, learners } = v;
  const kids = (await myStudents(ctx.school.id, ctx.user.id)).filter((k) => k.userId && k.userId !== ctx.user.id);
  const streams = manage && c.status === "live" ? await db.select({ id: s.streams.id, name: s.streams.name, level: s.levels.name }).from(s.streams).innerJoin(s.levels, eq(s.levels.id, s.streams.levelId)).where(and(eq(s.streams.schoolId, ctx.school.id))) : [];
  const [progress, inIt] = await Promise.all([isCreator || manage ? courseProgress(ctx, c.id) : null, kids.length ? childrenIn(ctx, c.id) : []]);
  const day = (d: Date) => d.toLocaleDateString(dateLocale(locale), { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Kampala" });
  return (
    <div className="space-y-6">
      <Link href="/market/courses" className="text-sm text-stone-500">{t("← Courses")}</Link>
      <div><h1 className="h1">{c.title}</h1><p className="muted">{v.creatorName} · {c.price ? formatUGX(c.price, ctx.school.currency) : t("Free")} · {t(MODE_LABEL[c.mode as Mode])}{c.mode !== "self_paced" ? fill(t(" (every %s days)"), c.dripDays) : ""}{c.cohortStart ? fill(t(" · starts %s"), when(c.cohortStart)) : ""} · <span className="badge" data-testid="course-status">{t(valueLabel(c.status))}</span></p>
        <p className="mt-2 whitespace-pre-wrap text-sm">{c.description}</p></div>

      {enrolment && (
        <div className="card space-y-2 text-sm">
          <p data-testid="joined">{t("You joined on")}{" "}{when(enrolment.enrolledAt)}.</p>
          {lessons.length > 0 && <Progress label={enrolment.completedAt ? t("Finished") : fill(t("%s of %s lessons done"), v.done, lessons.length)} percent={enrolment.completedAt ? 100 : percentDone(v.done, lessons.length)} />}
          {enrolment.completedAt && <p>{fill(t("You finished it on %s."), day(enrolment.completedAt))}{" "}<Link href={`/market/courses/${c.id}/certificate`} className="font-medium text-brand-700 underline">{t("Open your certificate")}</Link></p>}
        </div>
      )}
      {inIt.map((k) => (
        <div key={k.userId} className="card space-y-2 text-sm">
          <Progress label={`${k.name}: ${k.completedAt ? t("Finished") : fill(t("%s of %s lessons done"), k.done, lessons.length)}`} percent={k.completedAt ? 100 : percentDone(k.done, lessons.length)} />
          {k.completedAt && <Link href={`/market/courses/${c.id}/certificate?for=${k.userId}`} className="font-medium text-brand-700 underline">{t("Open the certificate")}</Link>}
        </div>
      ))}
      {!enrolment && !isCreator && c.status === "live" && ctx.perms.has("market.use") && (
        <div className="card space-y-2 text-sm">
          <RowAction action={joinCourse} hidden={{ courseId: c.id }} label={c.price ? fill(t("Join for %s"), formatUGX(c.price, ctx.school.currency)) : t("Join for free")} className="btn btn-sm" />
          {kids.map((k) => <RowAction key={k.id} action={joinCourse} hidden={{ courseId: c.id, forUserId: k.userId! }} label={fill(t("Join %s for %s"), k.firstName, c.price ? formatUGX(c.price, ctx.school.currency) : "free")} />)}
          {c.price > 0 && <p className="muted text-xs">{t("Paid from your wallet straight away. There are no refunds once you've joined.")}</p>}
        </div>
      )}
      {manage && streams.length > 0 && (
        <ActionForm action={enrolClass} className="card flex flex-wrap items-end gap-2 text-sm"><input type="hidden" name="courseId" value={c.id} />
          <div><label className="label" htmlFor="streamId">{t("Join a whole class")}{c.price ? fill(t(" (%s each, from your wallet)"), formatUGX(c.price, ctx.school.currency)) : ""}</label>
            <select id="streamId" name="streamId" className="input">{streams.map((x) => <option key={x.id} value={x.id}>{x.level} {x.name}</option>)}</select></div>
          <Submit className="btn-secondary btn-sm">{t("Join the class")}</Submit></ActionForm>
      )}

      <section className="space-y-3" aria-labelledby="lessons">
        <h2 id="lessons" className="text-lg font-semibold">{t("Lessons (")}{lessons.length})</h2>
        {lessons.map((l) => (
          <article key={l.id} className="card space-y-1 text-sm" data-testid="lesson">
            <div className="flex justify-between gap-2"><b>{l.position}. {l.title}{l.done && <span className="ms-2 badge">{t("Done")}</span>}</b>{l.opensAt && <span className="muted text-xs">{l.opensAt > new Date() ? `opens ${when(l.opensAt)}` : "open"}</span>}</div>
            {l.body ? <div className="whitespace-pre-wrap rounded bg-stone-50 p-3" data-testid="lesson-body">{l.body}</div> : <p className="muted text-xs">{enrolment ? t("Not open yet.") : t("Join to read it.")}</p>}
            {enrolment && !enrolment.completedAt && l.open && (!l.opensAt || l.opensAt <= new Date()) && <RowAction action={tickLesson} hidden={{ courseId: c.id, lessonId: l.id, done: l.done ? "0" : "1" }} label={l.done ? t("Mark as not done") : t("I've finished this lesson")} />}
          </article>
        ))}
        {!lessons.length && <p className="muted">{t("No lessons yet.")}</p>}
      </section>

      {isCreator && c.status !== "closed" && (
        <ActionForm action={addLesson} resetOnSuccess className="card max-w-2xl space-y-2"><input type="hidden" name="courseId" value={c.id} />
          <h2 className="font-semibold">{t("Add a lesson")}</h2>
          <input name="title" aria-label={t("Lesson title")} placeholder={t("Lesson title")} className="input" required /><FormFieldError name="title" />
          <textarea name="body" aria-label={t("The lesson")} className="input min-h-32" maxLength={20000} required />
          <Submit className="btn-secondary">{t("Add lesson")}</Submit></ActionForm>
      )}
      {progress && progress.rows.length > 0 && (
        <section className="space-y-2"><h2 className="text-lg font-semibold">{t("How learners are getting on")}</h2>
          <p className="muted text-sm">{fill(t("%s of %s have finished."), progress.finished, progress.rows.length)}</p>
          <div className="card overflow-x-auto p-0"><table className="table">
            <thead><tr><th>{t("Learner")}</th><th>{t("Lessons done")}</th><th>{t("Last lesson")}</th><th>{t("Finished")}</th><th>{t("Certificate")}</th></tr></thead>
            <tbody>{progress.rows.map((r) => (
              <tr key={r.userId}><td>{r.name}</td><td className="tabular-nums">{r.done} / {progress.lessons} ({r.percent}%)</td><td className="text-sm">{r.lastAt ? day(new Date(r.lastAt)) : ""}</td><td className="text-sm">{r.completedAt ? day(r.completedAt) : ""}</td>
                <td className="text-sm">{r.certificateNo && <Link href={`/market/courses/${c.id}/certificate?for=${r.userId}`} className="font-mono text-brand-700 underline">{r.certificateNo}</Link>}</td></tr>
            ))}</tbody></table></div>
        </section>
      )}
      {(isCreator || manage) && (
        <div className="flex flex-wrap gap-2 text-sm">
          {isCreator && c.status === "draft" && <RowAction action={setCourseStatus} hidden={{ courseId: c.id, status: "live" }} label={t("Publish")} className="btn btn-sm" />}
          {c.status === "live" && <RowAction action={setCourseStatus} hidden={{ courseId: c.id, status: "closed" }} label={t("Close to new learners")} />}
          <span className="muted">{learners} {learners === 1 ? "learner" : "learners"}</span>
        </div>
      )}
    </div>
  );
}

function Progress({ label, percent }: { label: string; percent: number }) {
  return (
    <div className="space-y-1"><div className="flex justify-between gap-2"><span>{label}</span><span className="tabular-nums">{percent}%</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-stone-200" role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-brand-600" style={{ width: `${percent}%` }} /></div></div>
  );
}
