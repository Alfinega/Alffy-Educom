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
import { courseView } from "@/lib/courses";
import { myStudents } from "@/lib/queries";
import { MODE_LABEL, type Mode } from "@/lib/course-rules";
import { addLesson, enrolClass, joinCourse, setCourseStatus } from "../actions";

export const metadata: Metadata = { title: "Course" };
const when = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });

export default async function Course({ params }: PageProps<"/market/courses/[id]">) {
  const ctx = await requirePage("market.use", "market.manage");
  requireModule(ctx, "marketplace");
  const v = await courseView(ctx, idParam((await params).id));
  if (!v) notFound();
  const { course: c, isCreator, manage, enrolment, lessons, learners } = v;
  const kids = (await myStudents(ctx.school.id, ctx.user.id)).filter((k) => k.userId && k.userId !== ctx.user.id);
  const streams = manage && c.status === "live" ? await db.select({ id: s.streams.id, name: s.streams.name, level: s.levels.name }).from(s.streams).innerJoin(s.levels, eq(s.levels.id, s.streams.levelId)).where(and(eq(s.streams.schoolId, ctx.school.id))) : [];
  return (
    <div className="space-y-6">
      <Link href="/market/courses" className="text-sm text-stone-500">← Courses</Link>
      <div><h1 className="h1">{c.title}</h1><p className="muted">{v.creatorName} · {c.price ? formatUGX(c.price, ctx.school.currency) : "Free"} · {MODE_LABEL[c.mode as Mode]}{c.mode !== "self_paced" ? ` (every ${c.dripDays} days)` : ""}{c.cohortStart ? ` · starts ${when(c.cohortStart)}` : ""} · <span className="badge" data-testid="course-status">{c.status}</span></p>
        <p className="mt-2 whitespace-pre-wrap text-sm">{c.description}</p></div>

      {enrolment && <p className="card text-sm" data-testid="joined">You joined on {when(enrolment.enrolledAt)}.</p>}
      {!enrolment && !isCreator && c.status === "live" && ctx.perms.has("market.use") && (
        <div className="card space-y-2 text-sm">
          <RowAction action={joinCourse} hidden={{ courseId: c.id }} label={c.price ? `Join for ${formatUGX(c.price, ctx.school.currency)}` : "Join for free"} className="btn btn-sm" />
          {kids.map((k) => <RowAction key={k.id} action={joinCourse} hidden={{ courseId: c.id, forUserId: k.userId! }} label={`Join ${k.firstName} for ${c.price ? formatUGX(c.price, ctx.school.currency) : "free"}`} />)}
          {c.price > 0 && <p className="muted text-xs">Paid from your wallet straight away. There are no refunds once you&apos;ve joined.</p>}
        </div>
      )}
      {manage && streams.length > 0 && (
        <ActionForm action={enrolClass} className="card flex flex-wrap items-end gap-2 text-sm"><input type="hidden" name="courseId" value={c.id} />
          <div><label className="label" htmlFor="streamId">Join a whole class{c.price ? ` (${formatUGX(c.price, ctx.school.currency)} each, from your wallet)` : ""}</label>
            <select id="streamId" name="streamId" className="input">{streams.map((x) => <option key={x.id} value={x.id}>{x.level} {x.name}</option>)}</select></div>
          <Submit className="btn-secondary btn-sm">Join the class</Submit></ActionForm>
      )}

      <section className="space-y-3" aria-labelledby="lessons">
        <h2 id="lessons" className="text-lg font-semibold">Lessons ({lessons.length})</h2>
        {lessons.map((l) => (
          <article key={l.id} className="card space-y-1 text-sm" data-testid="lesson">
            <div className="flex justify-between gap-2"><b>{l.position}. {l.title}</b>{l.opensAt && <span className="muted text-xs">{l.opensAt > new Date() ? `opens ${when(l.opensAt)}` : "open"}</span>}</div>
            {l.body ? <div className="whitespace-pre-wrap rounded bg-stone-50 p-3" data-testid="lesson-body">{l.body}</div> : <p className="muted text-xs">{enrolment ? "Not open yet." : "Join to read it."}</p>}
          </article>
        ))}
        {!lessons.length && <p className="muted">No lessons yet.</p>}
      </section>

      {isCreator && c.status !== "closed" && (
        <ActionForm action={addLesson} resetOnSuccess className="card max-w-2xl space-y-2"><input type="hidden" name="courseId" value={c.id} />
          <h2 className="font-semibold">Add a lesson</h2>
          <input name="title" aria-label="Lesson title" placeholder="Lesson title" className="input" required /><FormFieldError name="title" />
          <textarea name="body" aria-label="The lesson" className="input min-h-32" maxLength={20000} required />
          <Submit className="btn-secondary">Add lesson</Submit></ActionForm>
      )}
      {(isCreator || manage) && (
        <div className="flex flex-wrap gap-2 text-sm">
          {isCreator && c.status === "draft" && <RowAction action={setCourseStatus} hidden={{ courseId: c.id, status: "live" }} label="Publish" className="btn btn-sm" />}
          {c.status === "live" && <RowAction action={setCourseStatus} hidden={{ courseId: c.id, status: "closed" }} label="Close to new learners" />}
          <span className="muted">{learners} {learners === 1 ? "learner" : "learners"}</span>
        </div>
      )}
    </div>
  );
}
