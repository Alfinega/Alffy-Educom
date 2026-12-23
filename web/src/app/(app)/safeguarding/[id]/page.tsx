import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { safeguardingLeads } from "@/lib/moderation";
import { primaryContacts } from "@/lib/queries";
import { CASE_CATEGORIES } from "@/lib/safeguarding";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { addNote, updateCase } from "../actions";
import { idParam } from "@/lib/ids";
import { caseConversations } from "@/lib/e2e/server";
import { membersOf } from "@/lib/chat";
import { CaseChats } from "./case-chats";
import { openNow } from "@/lib/e2e/rules";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Safeguarding case") };
}
const when = (d: Date | null) => d ? d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" }) : "";

export default async function Case({ params }: PageProps<"/safeguarding/[id]">) {
  const { t } = await getT();
  const ctx = await requirePage("safeguarding.manage");
  const id = idParam((await params).id);
  const c = await db.query.safeguardingCases.findFirst({ where: and(eq(s.safeguardingCases.id, id), eq(s.safeguardingCases.schoolId, ctx.school.id)) });
  if (!c) notFound();
  await audit(ctx, "safeguarding.view", "safeguarding_case", c.id); // every look at a case is on record
  const [student, raiser, notes, leads] = await Promise.all([
    c.studentId ? db.query.students.findFirst({ where: eq(s.students.id, c.studentId) }) : null,
    c.raisedBy ? db.query.users.findFirst({ where: eq(s.users.id, c.raisedBy) }) : null,
    db.select({ n: s.safeguardingNotes, by: s.users.name }).from(s.safeguardingNotes).leftJoin(s.users, eq(s.users.id, s.safeguardingNotes.by)).where(eq(s.safeguardingNotes.caseId, c.id)).orderBy(asc(s.safeguardingNotes.createdAt)),
    safeguardingLeads(ctx.school.id),
  ]);
  const contact = student ? (await primaryContacts([student.id])).get(student.id) : undefined;
  const chats = await caseConversations(c.studentId, ctx.school.id);
  const chatMem = await membersOf(chats.map((x) => x.id));
  const reqs = await db.select({ r: s.chatAccessRequests, requester: s.users.name }).from(s.chatAccessRequests).innerJoin(s.users, eq(s.users.id, s.chatAccessRequests.requestedBy))
    .where(eq(s.chatAccessRequests.caseId, c.id)).orderBy(asc(s.chatAccessRequests.createdAt));
  return (
    <div className="space-y-6">
      <Link href="/safeguarding" className="text-sm text-stone-500">{t("← Safeguarding")}</Link>
      <div><h1 className="h1">{CASE_CATEGORIES[c.category as keyof typeof CASE_CATEGORIES] ?? c.category}{student ? ` · ${student.firstName} ${student.lastName}` : ""}</h1>
        <p className="muted">{t("Raised")}{" "}{when(c.createdAt)} by {raiser?.name ?? t("the content filter")} · <span className="badge">{c.severity}</span></p></div>
      <div className="grid gap-4 md:grid-cols-3">
        <div className="card md:col-span-2"><h2 className="mb-1 font-semibold">{t("What was reported")}</h2><p className="whitespace-pre-wrap text-sm">{c.summary}</p></div>
        <div className="card text-sm"><h2 className="mb-1 font-semibold">{t("Student")}</h2>{student ? (<><p>{student.firstName} {student.lastName} · {student.studentNo}</p>
          {contact && <p className="muted mt-1">{t("Primary contact:")}{" "}{contact.name}, {contact.phone}</p>}<p className="muted mt-2 text-xs">{t("Think before contacting a parent: they may be part of the concern.")}</p></>) : <p className="muted">{t("Not linked to a student.")}</p>}</div>
      </div>
      <ActionForm action={updateCase} className="card space-y-3">
        <>
          <input type="hidden" name="caseId" value={c.id} />
          <div className="grid gap-3 sm:grid-cols-3">
            <div><label className="label" htmlFor="status">{t("Status")}</label><select id="status" name="status" defaultValue={c.status} className="input"><option value="open">{t("Open")}</option><option value="in_progress">{t("In progress")}</option><option value="closed">{t("Closed")}</option></select></div>
            <div><label className="label" htmlFor="assignedTo">{t("Lead on this case")}</label><select id="assignedTo" name="assignedTo" defaultValue={c.assignedTo ?? ""} className="input"><option value="">{t("Unassigned")}</option>{leads.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div>
            <div><label className="label" htmlFor="outcome">{t("Outcome (needed to close)")}</label><input id="outcome" name="outcome" defaultValue={c.outcome ?? ""} className="input" /><FormFieldError name="outcome" /></div>
          </div>
          <Submit>{t("Update case")}</Submit>
        </>
      </ActionForm>
      <CaseChats caseId={c.id} me={ctx.user.id} open={c.status !== "closed"}
        chats={chats.map((x) => ({ id: x.id, name: x.title ?? chatMem.filter((m) => m.conversationId === x.id).map((m) => m.name).join(" and ") }))}
        requests={reqs.map(({ r, requester }) => ({ id: r.id, conversationId: r.conversationId, requestedBy: r.requestedBy, requester, reason: r.reason, minutes: r.minutes, status: r.status, endsAt: r.endsAt?.toISOString() ?? null, decider: r.decidedBy, live: openNow(r) }))} />
      <section className="card space-y-3">
        <h2 className="font-semibold">{t("Case notes")}</h2>
        {notes.map(({ n, by }) => <div key={n.id} className="border-l-2 border-stone-200 pl-3 text-sm"><p className="whitespace-pre-wrap">{n.note}</p><p className="muted text-xs">{by} · {when(n.createdAt)}</p></div>)}
        <ActionForm action={addNote} resetOnSuccess className="space-y-2">
          <input type="hidden" name="caseId" value={c.id} />
          <textarea name="note" className="input min-h-20" placeholder={t("What was done, who was spoken to, next steps")} required />
          <Submit className="btn-secondary">{t("Add note")}</Submit>
        </ActionForm>
      </section>
    </div>
  );
}
