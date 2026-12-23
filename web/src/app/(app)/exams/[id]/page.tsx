import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { deadline, totalMarks, windowOf } from "@/lib/exams";
import { finalizeAttempt, finalizeOverdue } from "@/lib/exam-store";
import { canTeach, myEnrolment } from "@/lib/learning";
import { activeYear, roster } from "@/lib/queries";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { RowAction } from "@/components/quick-form";
import { addQuestion, grantExtraTime, markShort, removeQuestion, setExamStatus, startExam } from "../actions";
import { ExamRunner } from "./runner";
import { addFromBank, saveToBank } from "../bank/actions";
import { listBank } from "@/lib/question-bank";
import { promptKey } from "@/lib/question-bank-rules";
import { idParam } from "@/lib/ids";
import { fill } from "@/lib/i18n-dict";
import { getLoc, getT } from "@/lib/i18n";
import { valueLabel } from "@/lib/i18n-format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Exam") };
}
const when = (d: Date, loc = "en-GB") => d.toLocaleString(loc, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });
const letter = (i: number) => String.fromCharCode(65 + i);

export default async function ExamPage({ params }: PageProps<"/exams/[id]">) {
  const { t } = await getT();
  const loc = await getLoc();
  const ctx = await requirePage("learning.teach", "learning.study");
  const id = idParam((await params).id);
  const e = await db.query.exams.findFirst({ where: and(eq(s.exams.id, id), eq(s.exams.schoolId, ctx.school.id)) });
  if (!e) notFound();
  const subject = await db.query.subjects.findFirst({ where: eq(s.subjects.id, e.subjectId) });
  const qs = await db.select().from(s.examQuestions).where(eq(s.examQuestions.examId, e.id)).orderBy(s.examQuestions.position);
  const head = (<>
    <Link href="/exams" className="text-sm text-stone-500">{t("← Exams")}</Link>
    <div><h1 className="h1">{e.title}</h1>
      <p className="muted">{subject?.name} · {when(e.opensAt, loc)} to {when(e.closesAt, loc)} · {e.durationMin}{" "}{t("minutes ·")}{" "}{qs.length}{" "}{t("questions,")}{" "}{fill(t("%s marks"), totalMarks(qs))}</p></div>
    {e.instructions && <div className="card whitespace-pre-wrap text-sm">{e.instructions}</div>}
  </>);

  if (ctx.perms.has("learning.teach") && await canTeach(ctx, e.streamId, e.subjectId)) {
    await finalizeOverdue(e.id);
    const year = await activeYear(ctx.school.id);
    const kids = year ? await roster(e.streamId, year.id) : [];
    const atts = await db.select().from(s.examAttempts).where(eq(s.examAttempts.examId, e.id));
    const shorts = qs.filter((q) => q.kind === "short");
    const closed = new Date() >= e.closesAt;
    const level = (await db.query.streams.findFirst({ where: eq(s.streams.id, e.streamId), columns: { levelId: true } }))?.levelId;
    const bank = await listBank(ctx, { subjectId: e.subjectId, levelId: level });
    const inExam = new Set(qs.map((q) => promptKey(q.prompt)));
    const fromBank = bank.filter((b) => !inExam.has(b.promptKey)).slice(0, 200);
    const banked = new Set(bank.map((b) => b.promptKey));
    return (
      <div className="space-y-6">{head}
        <div className="card flex flex-wrap items-center gap-3 text-sm">
          <span>{t("Status:")}{" "}<span className="badge">{t(valueLabel(e.status))}</span></span>
          {e.status === "draft" && <RowAction action={setExamStatus} hidden={{ examId: e.id, to: "scheduled" }} label={t("Schedule for students")} className="btn btn-sm" />}
          {e.status === "scheduled" && !atts.length && <RowAction action={setExamStatus} hidden={{ examId: e.id, to: "draft" }} label={t("Back to draft")} />}
          {e.status === "scheduled" && closed && <RowAction action={setExamStatus} hidden={{ examId: e.id, to: "released" }} label={t("Release results")} className="btn btn-sm" />}
        </div>

        <section className="space-y-3">
          <h2 className="font-semibold">{t("Questions")}</h2>
          {qs.map((q) => (
            <div key={q.id} className="card space-y-1 text-sm">
              <div className="flex justify-between gap-2"><b>{q.position}. {q.prompt}</b><span className="muted whitespace-nowrap text-xs">{q.marks} mark{q.marks === 1 ? "" : "s"}</span></div>
              {q.kind === "mcq" ? <ol className="ml-1">{q.options.map((o, i) => <li key={i} className={String(i) === q.answer ? "font-semibold text-green-700" : ""}>{letter(i)}. {o}{String(i) === q.answer ? " ✓" : ""}</li>)}</ol>
                : <p className="muted">{t("Short answer")}{q.answer ? fill(t(" · marking guide: %s"), q.answer) : ""}</p>}
              <div className="flex flex-wrap gap-2">
                {e.status === "draft" && <RowAction action={removeQuestion} hidden={{ examId: e.id, questionId: q.id }} label={t("Remove")} />}
                {!banked.has(promptKey(q.prompt)) && <RowAction action={saveToBank} hidden={{ questionId: q.id }} label={t("Save to question bank")} />}
              </div>
            </div>
          ))}
          {!qs.length && <p className="muted">{t("No questions yet.")}</p>}
          {e.status === "draft" && fromBank.length > 0 && (
            <ActionForm action={addFromBank} className="card space-y-3">
              <h3 className="font-semibold">{t("Add from the question bank")}</h3>
              <input type="hidden" name="examId" value={e.id} />
              <div className="max-h-80 space-y-2 overflow-y-auto">
                {fromBank.map((b) => (
                  <label key={b.id} className="flex items-start gap-2 text-sm"><input type="checkbox" name="itemId" value={b.id} className="mt-1" />
                    <span>{b.prompt} <span className="muted text-xs">({b.kind === "mcq" ? "multiple choice" : "short answer"}, {b.marks} mark{b.marks === 1 ? "" : "s"}{b.topic ? `, ${b.topic}` : ""})</span></span></label>
                ))}
              </div>
              <Submit className="btn-secondary">{t("Add ticked questions")}</Submit>
            </ActionForm>
          )}
          {e.status === "draft" && (
            <ActionForm action={addQuestion} resetOnSuccess className="card space-y-3">
              <h3 className="font-semibold">{t("Add a question")}</h3>
              <input type="hidden" name="examId" value={e.id} />
              <div className="grid gap-3 sm:grid-cols-4">
                <div><label className="label" htmlFor="kind">{t("Type")}</label><select id="kind" name="kind" className="input"><option value="mcq">{t("Multiple choice")}</option><option value="short">{t("Short answer")}</option></select></div>
                <div><label className="label" htmlFor="marks">{t("Marks")}</label><input id="marks" name="marks" type="number" min={1} max={50} defaultValue={1} className="input" /></div>
                <div className="sm:col-span-2"><label className="label" htmlFor="answer">{t("Right answer (letter for multiple choice; marking guide for short)")}</label><input id="answer" name="answer" className="input" /></div>
                <div className="sm:col-span-4"><label className="label" htmlFor="prompt">{t("Question")}</label><textarea id="prompt" name="prompt" className="input min-h-20" required /><FormFieldError name="prompt" /></div>
                <div className="sm:col-span-4"><label className="label" htmlFor="options">{t("Options, one per line (multiple choice only)")}</label><textarea id="options" name="options" className="input min-h-24" /></div>
              </div>
              <Submit>{t("Add question")}</Submit>
            </ActionForm>
          )}
        </section>

        {e.status !== "draft" && (
          <section className="space-y-3">
            <h2 className="font-semibold">{t("Students (")}{atts.length} of {kids.length}{" "}{t("started)")}</h2>
            {kids.map((k) => {
              const a = atts.find((x) => x.studentId === k.id);
              return (
                <div key={k.id} className="card space-y-2 text-sm">
                  <div className="flex flex-wrap justify-between gap-2"><b>{k.firstName} {k.lastName}</b>
                    <span className="muted text-xs">{!a ? t("Not started") : a.submittedAt ? fill(t("Submitted %s%s"), when(a.submittedAt, loc), a.autoSubmitted ? t(" (time ran out)") : "") : fill(t("In progress, ends %s"), when(deadline(e, a), loc))}
                      {a && a.focusLost > 0 && <span className="badge ml-2 bg-amber-100 text-amber-800">{t("left the tab")}{" "}{a.focusLost}×</span>}
                      {a?.extraMin ? <span className="badge ml-2">+{a.extraMin} min</span> : null}
                      {a?.submittedAt && <span className="badge ml-2">{a.score != null ? fill(t("Score %s/%s"), a.score, totalMarks(qs)) : fill(t("Auto %s, short answers to mark"), a.autoScore)}</span>}</span></div>
                  {a && !a.submittedAt && (
                    <ActionForm action={grantExtraTime} className="flex flex-wrap items-end gap-2">
                      <input type="hidden" name="attemptId" value={a.id} />
                      <div><label className="label" htmlFor={`min-${a.id}`}>{t("Extra minutes")}</label><input id={`min-${a.id}`} name="minutes" type="number" min={1} max={120} defaultValue={10} className="input w-24" /></div>
                      <div className="min-w-64 flex-1"><label className="label" htmlFor={`why-${a.id}`}>{t("Reason (e.g. power cut)")}</label><input id={`why-${a.id}`} name="reason" className="input" required /></div>
                      <Submit className="btn-secondary">{t("Give extra time")}</Submit>
                    </ActionForm>
                  )}
                  {a?.submittedAt && shorts.length > 0 && e.status !== "released" && (
                    <ActionForm action={markShort} className="space-y-2">
                      <input type="hidden" name="attemptId" value={a.id} />
                      {shorts.map((q) => (
                        <div key={q.id} className="flex flex-wrap items-end gap-2">
                          <div className="min-w-64 flex-1"><p className="text-xs text-stone-500">{q.position}. {q.prompt}</p><p className="whitespace-pre-wrap rounded-lg bg-stone-50 p-2">{a.answers[q.id] || <span className="muted">{t("No answer")}</span>}</p></div>
                          <div><label className="label" htmlFor={`m-${a.id}-${q.id}`}>/{q.marks}</label><input id={`m-${a.id}-${q.id}`} name={`q_${q.id}`} type="number" min={0} max={q.marks} defaultValue={a.manualScores[q.id] ?? ""} className="input w-20" /></div>
                        </div>
                      ))}
                      <Submit className="btn-secondary">{t("Save marks")}</Submit>
                    </ActionForm>
                  )}
                </div>
              );
            })}
          </section>
        )}
      </div>
    );
  }

  const me = await myEnrolment(ctx);
  if (!me || me.streamId !== e.streamId || e.status === "draft" || e.status === "closed") notFound();
  let a = await db.query.examAttempts.findFirst({ where: and(eq(s.examAttempts.examId, e.id), eq(s.examAttempts.studentId, me.student.id)) });
  if (a && !a.submittedAt) {
    const { overdue } = await import("@/lib/exams");
    if (overdue(e, a)) { await finalizeAttempt(a, true); a = await db.query.examAttempts.findFirst({ where: eq(s.examAttempts.id, a.id) }); }
  }

  if (e.status === "released") {
    if (!a) return <div className="space-y-6">{head}<p className="card muted">{t("You didn't sit this exam.")}</p></div>;
    return (
      <div className="space-y-6">{head}
        <div className="card"><h2 className="text-lg font-semibold">{t("Your result:")}{" "}{a.score} / {totalMarks(qs)}</h2></div>
        {qs.map((q) => {
          const mine = a.answers[q.id];
          const got = q.kind === "mcq" ? (mine === q.answer ? q.marks : 0) : (a.manualScores[q.id] ?? 0);
          return (
            <div key={q.id} className="card space-y-1 text-sm">
              <div className="flex justify-between gap-2"><b>{q.prompt}</b><span className="whitespace-nowrap text-xs">{got}/{q.marks}</span></div>
              {q.kind === "mcq" ? <p>{t("Your answer:")}{" "}{mine != null ? `${letter(+mine)}. ${q.options[+mine]}` : t("none")}{" "}{t("· Right answer:")}{" "}{letter(+(q.answer ?? 0))}. {q.options[+(q.answer ?? 0)]}</p>
                : <p className="whitespace-pre-wrap">{t("Your answer:")}{" "}{mine || t("none")}</p>}
            </div>
          );
        })}
      </div>
    );
  }

  if (a?.submittedAt) return <div className="space-y-6">{head}<p className="card">{t("Submitted")}{" "}{when(a.submittedAt, loc)}{a.autoSubmitted ? t(" when time ran out") : ""}{t(". Your answers are locked. Results appear here when your teacher releases them.")}</p></div>;

  if (!a) {
    const w = windowOf(e);
    return (
      <div className="space-y-6">{head}
        {w === "open" ? (
          <ActionForm action={startExam} className="card space-y-3 text-sm">
            <input type="hidden" name="examId" value={e.id} />
            <p>{t("You have")}{" "}<b>{fill(t("%s minutes"), e.durationMin)}</b>{" "}{t("once you start, and the exam closes at")}{" "}{when(e.closesAt, loc)}{t(". Answers save every 30 seconds and are also kept on this device. If your connection drops, keep going: your answers are sent when you're back. Leaving this tab is recorded for your teacher.")}</p>
            <Submit>{t("Start exam")}</Submit>
          </ActionForm>
        ) : <p className="card muted">{w === "not_open" ? fill(t("The exam opens %s."), when(e.opensAt, loc)) : t("The exam has closed.")}</p>}
      </div>
    );
  }

  const byId = new Map(qs.map((q) => [q.id, q]));
  const ordered = a.order.map((qid) => byId.get(qid)).filter((q) => !!q).map((q) => ({ id: q.id, kind: q.kind, prompt: q.prompt, options: q.options, marks: q.marks }));
  return (
    <div className="space-y-4">{head}
      <ExamRunner attemptId={a.id} questions={ordered} initial={a.answers} deadline={deadline(e, a).toISOString()} serverNow={new Date().toISOString()} />
    </div>
  );
}
