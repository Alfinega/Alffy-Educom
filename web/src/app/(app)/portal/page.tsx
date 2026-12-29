import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage, requireModule } from "@/lib/auth";
import { activeYear, currentTerm, streamsOf, streamLabel, todayUG } from "@/lib/queries";
import { attendancePct, type Mark } from "@/lib/attendance";
import { defaultTimetable, periodTime, schoolDay } from "@/lib/timetable";
import { paidByInvoice, partsByInvoice } from "@/lib/fees";
import { PartsLine } from "@/components/parts-line";
import { formatUGX } from "@/lib/money";
import { UpcomingOnlineClasses } from "../online-classes/upcoming-card";
import { toConfirm } from "@/lib/consent-rules";
import { recordsOf, statesOf } from "@/lib/consents";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Portal") };
}

export default async function Portal() {
  const ctx = await requirePage("portal");
  requireModule(ctx, "portal");
  // Relational scope: a parent sees only children linked to their account; a student sees only themself.
  const kids = await db.selectDistinct({ st: s.students }).from(s.students)
    .leftJoin(s.studentGuardians, eq(s.studentGuardians.studentId, s.students.id))
    .leftJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId))
    .where(and(eq(s.students.schoolId, ctx.school.id), or(eq(s.guardians.userId, ctx.user.id), eq(s.students.userId, ctx.user.id))));
  const [year, term, streams] = await Promise.all([activeYear(ctx.school.id), currentTerm(ctx.school.id), streamsOf(ctx.school.id)]);
  const isStudent = ctx.roles.has("student") && !ctx.roles.has("parent");
  const { t } = await getT();
  const today = todayUG();
  // In the app only: nothing is sent to parents about this (C-EDU-133).
  const own = isStudent ? [] : kids.filter((k) => k.st.userId !== ctx.user.id);
  const answers = await recordsOf(own.map((k) => k.st.id));
  const toAnswer = own.filter((k) => toConfirm(statesOf(k.st, answers.get(k.st.id))).length).map((k) => k.st.firstName);
  const weekday = schoolDay(today);
  const cfg = ctx.school.settings.timetable ?? defaultTimetable;
  const subjects = new Map((await db.select({ id: s.subjects.id, name: s.subjects.name }).from(s.subjects).where(eq(s.subjects.schoolId, ctx.school.id))).map((x) => [x.id, x.name]));
  const news = await db.select().from(s.announcements)
    .where(and(eq(s.announcements.schoolId, ctx.school.id), inArray(s.announcements.audience, ["all", isStudent ? "students" : "parents"])))
    .orderBy(desc(s.announcements.createdAt)).limit(3);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="h1">{t(isStudent ? "My school" : "My children")}</h1><p className="muted">{term ? `${term.name}, ${term.year}` : ""}</p></div>
        <div className="flex gap-2">{!isStudent && <><Link href="/portal/slips" className="btn-secondary btn-sm">{t("Permission slips")}</Link><Link href="/portal/changes" className="btn-secondary btn-sm">{t("Correct details")}</Link><Link href="/portal/consents" className="btn-secondary btn-sm">{t("Consents")}</Link></>}<Link href="/safeguarding" className="btn-secondary btn-sm">{t("Report a concern")}</Link></div></div>
      {toAnswer.length > 0 && (
        <div className="card border-amber-300 text-sm" data-testid="consents-to-answer">
          <h2 className="font-semibold">{t("Consent questions to answer")}</h2>
          <p className="mt-1">{fill(t("Please check the consent answers for %s. The school needs to know what you agree to, and only you can confirm it."), toAnswer.join(", "))}</p>
          <Link href="/portal/consents" className="btn btn-sm mt-3">{t("Answer the questions")}</Link>
        </div>
      )}
      <UpcomingOnlineClasses ctx={ctx} />
      {news.length > 0 && (
        <div className="card space-y-2">
          <div className="flex justify-between"><h2 className="font-semibold">{t("Latest from school")}</h2><Link href="/announcements" className="text-sm text-brand-700">{t("All announcements")}</Link></div>
          {news.map((n) => <div key={n.id} className="text-sm"><span className="font-medium">{n.title}</span> <span className="text-stone-500">· {n.body.slice(0, 140)}</span></div>)}
        </div>
      )}
      {!kids.length && <div className="card muted">{t("No children are linked to your account yet. Ask the school office to link you.")}</div>}
      <div className="grid gap-4 md:grid-cols-2">
        {await Promise.all(kids.map(async ({ st }) => {
          const enrol = year ? await db.query.enrolments.findFirst({ where: and(eq(s.enrolments.studentId, st.id), eq(s.enrolments.yearId, year.id)) }) : undefined;
          const stream = streams.find((x) => x.id === enrol?.streamId);
          const inv = term ? await db.query.invoices.findFirst({ where: and(eq(s.invoices.studentId, st.id), eq(s.invoices.termId, term.id)) }) : undefined;
          const paid = inv ? (await paidByInvoice([inv.id])).get(inv.id) ?? 0 : 0;
          const parts = inv ? (await partsByInvoice([inv.id])).get(inv.id) : undefined;
          const receipts = inv ? await db.select({ id: s.payments.id, no: s.payments.receiptNo, amount: s.payments.amount }).from(s.payments)
            .where(and(eq(s.payments.invoiceId, inv.id), eq(s.payments.status, "cleared"))).orderBy(s.payments.clearedAt) : [];
          const marks = term ? await db.select().from(s.attendance).where(and(eq(s.attendance.studentId, st.id), gte(s.attendance.date, term.startsOn), lte(s.attendance.date, term.endsOn))).orderBy(desc(s.attendance.date)) : [];
          const pct = attendancePct(marks.map((m) => m.status as Mark));
          const last = marks[0];
          const lessons = term && enrol && weekday ? await db.select().from(s.timetableSlots).where(and(eq(s.timetableSlots.termId, term.id), eq(s.timetableSlots.streamId, enrol.streamId), eq(s.timetableSlots.day, weekday))) : [];
          return (
            <div key={st.id} className="card space-y-3">
              <div>
                <div className="text-lg font-semibold">{st.firstName} {st.lastName}</div>
                <div className="muted">{stream ? streamLabel(stream) : t("Not enrolled this year")} · {st.studentNo}</div>
              </div>
              <div className="rounded-lg bg-stone-50 p-3 text-sm">
                <div className="flex justify-between"><span>{t("Attendance this term")}</span><span className="font-semibold">{pct == null ? t("No records") : `${pct}%`}</span></div>
                {last && <div className="mt-1 text-xs text-stone-500">{t("Last marked")} {last.date}: <span className={last.status === "absent" ? "font-medium text-red-600" : ""}>{t(last.status)}</span></div>}
                {marks.filter((m) => m.status === "absent").length > 0 && <div className="text-xs text-stone-500">{t("Days absent")}: {marks.filter((m) => m.status === "absent").map((m) => m.date).slice(0, 6).join(", ")}</div>}
              </div>
              {lessons.length > 0 && (
                <div className="rounded-lg bg-stone-50 p-3 text-sm">
                  <div className="mb-1">{t("Today's lessons")}</div>
                  {lessons.sort((a, b) => a.period - b.period).map((l) => <div key={l.id} className="text-xs"><span className="text-stone-500">{periodTime(l.period, cfg)}</span> {subjects.get(l.subjectId)}{l.room ? ` · ${l.room}` : ""}</div>)}
                </div>
              )}
              {inv && (
                <div className="rounded-lg bg-stone-50 p-3 text-sm">
                  <div className="flex justify-between"><span>{t("School fees")}</span><span className="badge">{t(inv.status)}</span></div>
                  <div className="mt-1 text-xl font-semibold">{formatUGX(inv.amount - inv.discount - paid, ctx.school.currency)} <span className="text-sm font-normal text-stone-500">{t("to pay")}</span></div>
                  <PartsLine parts={parts} paid={paid} today={today} />
                  <div className="text-xs text-stone-500">{t("Pay by MTN MoMo or Airtel Money with invoice")} {inv.number}.</div>
                  {receipts.length > 0 && <div className="mt-2 flex flex-wrap gap-2 text-xs">{t("Receipts")}: {receipts.map((r) => <Link key={r.id} href={`/fees/receipt/${r.id}`} className="font-mono underline">{r.no} ({formatUGX(r.amount, ctx.school.currency)})</Link>)}</div>}
                </div>
              )}
              {await (async () => {
                // Latest published results, and (for the class) what's due: spec 12.1 and 12.2 dashboards.
                const grades = term ? await db.select({ subject: s.subjects.name, total: s.assessments.total, grade: s.assessments.grade }).from(s.assessments)
                  .innerJoin(s.subjects, eq(s.subjects.id, s.assessments.subjectId))
                  .where(and(eq(s.assessments.studentId, st.id), eq(s.assessments.termId, term.id), eq(s.assessments.status, "published"))).orderBy(desc(s.assessments.updatedAt)).limit(4) : [];
                const now = new Date();
                const due = enrol ? await db.select({ id: s.assignments.id, title: s.assignments.title, dueAt: s.assignments.dueAt }).from(s.assignments)
                  .leftJoin(s.submissions, and(eq(s.submissions.assignmentId, s.assignments.id), eq(s.submissions.studentId, st.id)))
                  .where(and(eq(s.assignments.streamId, enrol.streamId), gte(s.assignments.dueAt, now), isNull(s.submissions.id))).orderBy(s.assignments.dueAt).limit(3) : [];
                const exams = enrol ? await db.select({ id: s.exams.id, title: s.exams.title, opensAt: s.exams.opensAt }).from(s.exams)
                  .where(and(eq(s.exams.streamId, enrol.streamId), eq(s.exams.status, "scheduled"), gte(s.exams.closesAt, now))).orderBy(s.exams.opensAt).limit(3) : [];
                const d = (x: Date) => x.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });
                return (<>
                  {grades.length > 0 && <div className="rounded-lg bg-stone-50 p-3 text-sm"><div className="mb-1">{t("Latest results")}</div>
                    {grades.map((g) => <div key={g.subject} className="flex justify-between text-xs"><span>{g.subject}</span><span className="font-medium">{g.total ?? "–"} {g.grade && `(${g.grade})`}</span></div>)}</div>}
                  {(due.length > 0 || exams.length > 0) && <div className="rounded-lg bg-stone-50 p-3 text-sm"><div className="mb-1">{t("Coming up")}</div>
                    {due.map((a) => <div key={a.id} className="text-xs">{t("Assignment")}: <Link href={`/assignments/${a.id}`} className="underline">{a.title}</Link> <span className="text-stone-500">{t("due")} {d(a.dueAt)}</span></div>)}
                    {exams.map((e) => <div key={e.id} className="text-xs">{t("Exam")}: {e.title} <span className="text-stone-500">{t("opens")} {d(e.opensAt)}</span></div>)}</div>}
                </>);
              })()}
              {stream && <Link className="btn-secondary" href="/topics">{t("Topics covered in class")}</Link>}
              {term && <Link className="btn-secondary" href={`/reports/${st.id}?term=${term.id}`}>{t("View report card")}</Link>}
              <Link className="btn-secondary" href={`/reports/${st.id}/transcript`}>{t("Transcript")}</Link>
            </div>
          );
        }))}
      </div>
    </div>
  );
}
