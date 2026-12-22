import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { canTeach, myEnrolment } from "@/lib/learning";
import { activeYear, roster } from "@/lib/queries";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { markWork, submitWork } from "../actions";
import { idParam } from "@/lib/ids";
import { RubricTable } from "../rubric-view";
import { describeMatches } from "@/lib/plagiarism";
import { FLAG_AT } from "@/lib/moderation-rules";

export const metadata: Metadata = { title: "Assignment" };
const when = (d: Date) => d.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });

export default async function AssignmentPage({ params }: PageProps<"/assignments/[id]">) {
  const ctx = await requirePage("learning.teach", "learning.study");
  const id = idParam((await params).id);
  const a = await db.query.assignments.findFirst({ where: and(eq(s.assignments.id, id), eq(s.assignments.schoolId, ctx.school.id)) });
  if (!a) notFound();
  const subject = await db.query.subjects.findFirst({ where: eq(s.subjects.id, a.subjectId) });
  const head = (<>
    <Link href="/assignments" className="text-sm text-stone-500">← Assignments</Link>
    <div><h1 className="h1">{a.title}</h1><p className="muted">{subject?.name} · due {when(a.dueAt)} · out of {a.maxScore}{a.allowLate ? "" : " · no late work"}</p></div>
    <div className="card whitespace-pre-wrap text-sm">{a.instructions}</div>
    {a.rubric && <div className="card space-y-2"><h2 className="font-semibold">How it will be marked</h2><RubricTable rubric={a.rubric} /></div>}
  </>);

  if (ctx.perms.has("learning.teach") && await canTeach(ctx, a.streamId, a.subjectId)) {
    const year = await activeYear(ctx.school.id);
    const kids = year ? await roster(a.streamId, year.id) : [];
    const subs = await db.select().from(s.submissions).where(eq(s.submissions.assignmentId, a.id));
    const said = await describeMatches(subs, new Set(kids.map((k) => k.id)));
    return (
      <div className="space-y-6">{head}
        <section className="space-y-3">
          <h2 className="font-semibold">{subs.length} of {kids.length} handed in</h2>
          {kids.map((k) => {
            const sub = subs.find((x) => x.studentId === k.id);
            return (
              <div key={k.id} className="card space-y-2 text-sm">
                <div className="flex flex-wrap justify-between gap-2"><b>{k.firstName} {k.lastName}</b>
                  <span className="muted text-xs">{sub ? `Handed in ${when(sub.submittedAt)}${sub.late ? " (late)" : ""}` : "Not handed in"}</span></div>
                {sub && (<>
                  {!!sub.similarity?.matches.length && (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900" data-testid="similarity">
                      <p className="font-semibold">Possible copying (flagged at {Math.round(FLAG_AT * 100)}% or more matching wording). Check before deciding.</p>
                      {sub.similarity.matches.map((m) => <p key={m.submissionId}>{said(m)}</p>)}
                    </div>
                  )}
                  <p className="whitespace-pre-wrap rounded-lg bg-stone-50 p-3">{sub.body}</p>
                  <ActionForm action={markWork} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="submissionId" value={sub.id} />
                    {a.rubric ? (
                      <div className="w-full"><RubricTable rubric={a.rubric} picks={sub.rubricPicks} name="pick" />{sub.markedAt && <p className="mt-1 text-xs text-stone-500">Current mark {sub.score}/{a.maxScore}</p>}</div>
                    ) : (
                      <div><label className="label" htmlFor={`score-${sub.id}`}>Score /{a.maxScore}</label><input id={`score-${sub.id}`} name="score" type="number" min={0} max={a.maxScore} defaultValue={sub.score ?? ""} className="input w-24" required /><FormFieldError name="score" /></div>
                    )}
                    <div className="min-w-64 flex-1"><label className="label" htmlFor={`fb-${sub.id}`}>Feedback</label><input id={`fb-${sub.id}`} name="feedback" defaultValue={sub.feedback ?? ""} className="input" /></div>
                    <Submit className="btn-secondary">{sub.markedAt ? "Update mark" : "Save mark"}</Submit>
                  </ActionForm>
                </>)}
              </div>
            );
          })}
        </section>
      </div>
    );
  }

  const me = await myEnrolment(ctx);
  if (!me || me.streamId !== a.streamId) notFound();
  const sub = await db.query.submissions.findFirst({ where: and(eq(s.submissions.assignmentId, a.id), eq(s.submissions.studentId, me.student.id)) });
  const closed = new Date() > a.dueAt && !a.allowLate;
  return (
    <div className="space-y-6">{head}
      {sub?.markedAt ? (
        <div className="card space-y-2 text-sm"><h2 className="font-semibold">Marked: {sub.score}/{a.maxScore}</h2>{a.rubric && <RubricTable rubric={a.rubric} picks={sub.rubricPicks} />}{sub.feedback && <p>Feedback: {sub.feedback}</p>}<p className="whitespace-pre-wrap rounded-lg bg-stone-50 p-3">{sub.body}</p></div>
      ) : closed && !sub ? <p className="card muted">The deadline has passed.</p> : (
        <ActionForm action={submitWork} className="card space-y-3">
          <input type="hidden" name="assignmentId" value={a.id} />
          <label className="label" htmlFor="body">Your answer</label>
          <textarea id="body" name="body" defaultValue={sub?.body ?? ""} className="input min-h-48" required />
          <FormFieldError name="body" />
          <Submit>{sub ? "Update my answer" : "Hand in"}</Submit>
        </ActionForm>
      )}
    </div>
  );
}
