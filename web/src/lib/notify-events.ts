import "server-only";
import { formatMoney } from "./money";
import { and, desc, eq, inArray, isNotNull, isNull, like } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { waitingFor } from "./approvals";
import type { NotificationKind } from "./notifications";
import { wantsNotice, type NoticeTopic } from "./notice-topics";
import { emit } from "@/lib/webhooks";
import { queuePush } from "./push";

/**
 * Who hears about what. Every module calls one of these after its change is saved; a failure here never
 * undoes the change (notices are best effort), it is only logged.
 */

type Note = { kind?: NotificationKind; topic?: NoticeTopic; title: string; body?: string; href?: string | null };

/** Inserts one notification per person (duplicates and the person who did it are left out). */
export async function notifyMany(userIds: (string | null | undefined)[], n: Note, opts: { except?: string | null; skipIfUnreadSameHref?: boolean } = {}) {
  try {
    let ids = [...new Set(userIds.filter((x): x is string => !!x && x !== opts.except))];
    if (!ids.length) return;
    if (n.topic) {
      // People who switched this topic off in their notification settings (C-EDU-017).
      const muted = new Set((await db.select({ id: s.users.id, m: s.users.mutedTopics }).from(s.users).where(inArray(s.users.id, ids)))
        .filter((u) => !wantsNotice(u.m, n.topic)).map((u) => u.id));
      ids = ids.filter((u) => !muted.has(u));
      if (!ids.length) return;
    }
    if (opts.skipIfUnreadSameHref && n.href) {
      // A busy chat makes one unread notice per conversation, not one per message.
      const already = new Set((await db.select({ u: s.notifications.userId }).from(s.notifications)
        .where(and(inArray(s.notifications.userId, ids), eq(s.notifications.href, n.href), isNull(s.notifications.readAt)))).map((r) => r.u));
      ids = ids.filter((u) => !already.has(u));
    }
    for (let i = 0; i < ids.length; i += 500) {
      await db.insert(s.notifications).values(ids.slice(i, i + 500).map((userId) => ({ userId, kind: n.kind ?? "system", title: n.title, body: n.body ?? "", href: n.href ?? null })));
    }
    queuePush(ids, n);
  } catch (e) {
    console.error("notify failed", e);
  }
}

/** The student's own account and every guardian with an account. */
export async function familyOf(studentIds: string[]) {
  if (!studentIds.length) return [];
  const [kids, parents] = await Promise.all([
    db.select({ u: s.students.userId }).from(s.students).where(and(inArray(s.students.id, studentIds), isNotNull(s.students.userId))),
    db.select({ u: s.guardians.userId }).from(s.studentGuardians).innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId))
      .where(and(inArray(s.studentGuardians.studentId, studentIds), isNotNull(s.guardians.userId))),
  ]);
  return [...kids, ...parents].map((r) => r.u!);
}

/** Students actively enrolled in a class. */
export async function studentsIn(streamId: string) {
  return (await db.select({ id: s.enrolments.studentId }).from(s.enrolments).where(and(eq(s.enrolments.streamId, streamId), eq(s.enrolments.status, "active")))).map((r) => r.id);
}

/** People in a school with any of these roles. */
export async function schoolPeople(schoolId: string, roles: ("institution_admin" | "hod" | "staff" | "student" | "parent")[]) {
  return (await db.select({ u: s.memberships.userId }).from(s.memberships).where(and(eq(s.memberships.schoolId, schoolId), inArray(s.memberships.role, roles)))).map((r) => r.u);
}

export const studentName = async (id: string) => {
  const st = await db.query.students.findFirst({ where: eq(s.students.id, id), columns: { firstName: true, lastName: true } });
  return st ? `${st.firstName} ${st.lastName}` : "Your child";
};

/* ---------- "Waiting for you": a notice when something new joins one of your approval queues ---------- */

const lastChecked = new Map<string, number>();

/**
 * Compares what is waiting for this person with the last notice of each kind and adds a notice when a queue grew.
 * Covers every approval chain (leave, payroll, results, admissions, marketplace, wallets, safeguarding,
 * transcripts, support sign-in, payouts, switch-offs) without each module knowing who its approvers are.
 * Runs at most once a minute per person and school, when their bell or app asks for notifications.
 */
export async function syncWaiting(ctx: Ctx) {
  const key = `${ctx.user.id}:${ctx.school.id}`;
  if (Date.now() - (lastChecked.get(key) ?? 0) < 60_000) return;
  lastChecked.set(key, Date.now());
  try {
    const items = await waitingFor(ctx);
    for (const w of items) {
      const prefix = `Waiting for you: ${w.label}`;
      const last = await db.query.notifications.findFirst({
        where: and(eq(s.notifications.userId, ctx.user.id), eq(s.notifications.kind, "approval"), like(s.notifications.title, `${prefix}%`), eq(s.notifications.href, w.href)),
        orderBy: desc(s.notifications.createdAt),
      });
      const before = last ? Number(/\((\d+)\)$/.exec(last.title)?.[1] ?? 0) : 0;
      if (w.count > before) {
        await db.insert(s.notifications).values({
          userId: ctx.user.id, kind: "approval", title: `${prefix} (${w.count})`,
          body: `${ctx.school.name}${w.note ? ` · ${w.note}` : ""}`, href: w.href,
        });
      } else if (last && w.count < before) {
        // Keep the count honest without a new notice: shrink the last one quietly.
        await db.update(s.notifications).set({ title: `${prefix} (${w.count})` }).where(eq(s.notifications.id, last.id));
      }
    }
  } catch (e) {
    console.error("syncWaiting failed", e);
  }
}

/* ---------- Events, one per module ---------- */

/** Announcement posted (website or app): everyone in its audience. */
export async function onAnnouncement(ctx: Ctx, a: { title: string; body: string; audience: string; streamId?: string | null }) {
  const sid = ctx.school.id;
  let ids: string[] = [];
  if (a.audience === "stream" && a.streamId) ids = await familyOf(await studentsIn(a.streamId));
  else if (a.audience === "staff") ids = await schoolPeople(sid, ["institution_admin", "hod", "staff"]);
  else if (a.audience === "parents") ids = await schoolPeople(sid, ["parent"]);
  else if (a.audience === "students") ids = await schoolPeople(sid, ["student"]);
  else ids = await schoolPeople(sid, ["institution_admin", "hod", "staff", "student", "parent"]);
  await notifyMany(ids, { kind: "school", topic: "announcements", title: `Announcement: ${a.title}`, body: a.body.slice(0, 160), href: "/announcements" }, { except: ctx.user.id });
}

/** Class results published: the students and their parents. */
export async function onResultsPublished(ctx: Ctx, streamId: string, subjectId: string, termId?: string) {
  await emit(ctx.school.id, "results.published", { streamId, subjectId, termId: termId ?? null });
  const subject = await db.query.subjects.findFirst({ where: eq(s.subjects.id, subjectId), columns: { name: true } });
  const ids = await db.selectDistinct({ id: s.assessments.studentId }).from(s.assessments)
    .where(and(eq(s.assessments.streamId, streamId), eq(s.assessments.subjectId, subjectId), eq(s.assessments.status, "published")));
  await notifyMany(await familyOf(ids.map((r) => r.id)), { kind: "school", topic: "results", title: `Results published: ${subject?.name ?? "a subject"}`, body: ctx.school.name, href: "/portal" });
}

/** A published grade was corrected. */
export async function onGradeCorrected(ctx: Ctx, studentId: string, subjectName: string) {
  await notifyMany(await familyOf([studentId]), { kind: "school", topic: "results", title: `Result corrected: ${subjectName}`, body: `${await studentName(studentId)} · ${ctx.school.name}`, href: "/portal" });
}

/** A child newly marked absent or late today. */
export async function onAttendanceAlerts(ctx: Ctx, rows: { studentId: string; status: string }[]) {
  for (const r of rows) {
    const name = await studentName(r.studentId);
    await notifyMany(await familyOf([r.studentId]), { kind: "school", topic: "attendance", title: `${name} was marked ${r.status} today`, body: ctx.school.name, href: "/portal" }, { except: ctx.user.id });
  }
}

/** The currency a school keeps its money in (C-EDU-080). */
async function currencyOfSchool(schoolId: string) {
  return (await db.query.schools.findFirst({ where: eq(s.schools.id, schoolId), columns: { currency: true } }))?.currency ?? "UGX";
}

/** Fee payment cleared: the family gets the receipt number. */
export async function onPaymentCleared(paymentId: string) {
  try {
    const p = await db.query.payments.findFirst({ where: eq(s.payments.id, paymentId) });
    const inv = p && await db.query.invoices.findFirst({ where: eq(s.invoices.id, p.invoiceId) });
    if (!p || !inv) return;
    await emit(p.schoolId, "payment.cleared", { paymentId: p.id, invoiceId: inv.id, studentId: inv.studentId, amount: Number(p.amount), receiptNo: p.receiptNo });
    await notifyMany(await familyOf([inv.studentId]), {
      kind: "school", topic: "fees", title: `Payment received: ${formatMoney(Number(p.amount), await currencyOfSchool(p.schoolId))}`,
      body: `${await studentName(inv.studentId)} · invoice ${inv.number}${p.receiptNo ? ` · receipt ${p.receiptNo}` : ""}`, href: "/portal",
    });
  } catch (e) { console.error("onPaymentCleared", e); }
}

export async function onPaymentFailed(paymentId: string) {
  try {
    const p = await db.query.payments.findFirst({ where: eq(s.payments.id, paymentId) });
    const inv = p && await db.query.invoices.findFirst({ where: eq(s.invoices.id, p.invoiceId) });
    if (!p || !inv) return;
    await notifyMany(await familyOf([inv.studentId]), { kind: "school", topic: "fees", title: "A fee payment didn't go through", body: `Invoice ${inv.number}. Try again or pay at the school.`, href: "/portal" });
  } catch (e) { console.error("onPaymentFailed", e); }
}

/** New term invoices: each family hears about its own. */
export async function onInvoicesGenerated(invoiceIds: string[]) {
  if (!invoiceIds.length) return;
  const invs = await db.select().from(s.invoices).where(inArray(s.invoices.id, invoiceIds));
  for (const inv of invs) {
    await notifyMany(await familyOf([inv.studentId]), {
      kind: "school", topic: "fees", title: `New fees invoice: ${formatMoney(Number(inv.amount), await currencyOfSchool(inv.schoolId))}`,
      body: `${await studentName(inv.studentId)} · due ${inv.dueOn}`, href: "/portal",
    });
  }
}

/** New chat message: the other members (one unread notice per conversation; no message text, it's private). */
export async function onChatMessage(ctx: Ctx, conversationId: string) {
  const members = await db.select({ u: s.conversationMembers.userId }).from(s.conversationMembers).where(eq(s.conversationMembers.conversationId, conversationId));
  await notifyMany(members.map((m) => m.u), { kind: "school", topic: "chat", title: `New message from ${ctx.user.name}`, href: `/chat?c=${conversationId}` }, { except: ctx.user.id, skipIfUnreadSameHref: true });
}

/** Assignment set: the class and their parents. */
export async function onAssignmentSet(ctx: Ctx, a: { streamId: string; title: string; dueAt: Date }) {
  await notifyMany(await familyOf(await studentsIn(a.streamId)), {
    kind: "school", topic: "learning", title: `New assignment: ${a.title}`, body: `Due ${a.dueAt.toLocaleString("en-GB", { timeZone: "Africa/Kampala", dateStyle: "medium", timeStyle: "short" })}`, href: "/assignments",
  }, { except: ctx.user.id });
}

/** Work submitted: the teacher who set it. Marked: the student and parents. */
export async function onWorkSubmitted(assignmentId: string, studentId: string) {
  const a = await db.query.assignments.findFirst({ where: eq(s.assignments.id, assignmentId) });
  if (a?.createdBy) await notifyMany([a.createdBy], { kind: "school", topic: "learning", title: `Work handed in: ${a.title}`, body: await studentName(studentId), href: "/assignments" }, { skipIfUnreadSameHref: false });
}
export async function onWorkMarked(assignmentId: string, studentId: string) {
  const a = await db.query.assignments.findFirst({ where: eq(s.assignments.id, assignmentId) });
  if (a) await notifyMany(await familyOf([studentId]), { kind: "school", topic: "learning", title: `Assignment marked: ${a.title}`, body: await studentName(studentId), href: "/assignments" });
}

/** Exam scheduled: the class. Results released: the class and parents. */
export async function onExamStatus(ctx: Ctx, examId: string, status: string) {
  const e = await db.query.exams.findFirst({ where: eq(s.exams.id, examId) });
  if (!e) return;
  const students = await studentsIn(e.streamId);
  if (status === "scheduled") {
    const kids = (await db.select({ u: s.students.userId }).from(s.students).where(and(inArray(s.students.id, students.length ? students : ["00000000-0000-0000-0000-000000000000"]), isNotNull(s.students.userId)))).map((r) => r.u);
    await notifyMany(kids, { kind: "school", topic: "learning", title: `Exam scheduled: ${e.title}`, body: `Opens ${e.opensAt.toLocaleString("en-GB", { timeZone: "Africa/Kampala", dateStyle: "medium", timeStyle: "short" })} · ${e.durationMin} min`, href: "/exams" }, { except: ctx.user.id });
  } else if (status === "released") {
    await notifyMany(await familyOf(students), { kind: "school", topic: "results", title: `Exam results released: ${e.title}`, href: "/exams" }, { except: ctx.user.id });
  }
}

/** Leave decided: the person who asked. */
export async function onLeaveDecided(leaveId: string) {
  const l = await db.query.leaveRequests.findFirst({ where: eq(s.leaveRequests.id, leaveId) });
  const m = l && await db.query.memberships.findFirst({ where: eq(s.memberships.id, l.membershipId) });
  if (!l || !m) return;
  const word = l.status === "approved" ? "approved" : l.status === "rejected" ? "declined" : l.status === "hod_approved" ? "approved by your HOD (waiting for the admin)" : l.status;
  await notifyMany([m.userId], { kind: "school", topic: "hr", title: `Leave ${word}`, body: `${l.type} leave, ${l.startsOn} to ${l.endsOn}`, href: "/hr" });
}

/** A strike, warning or restriction on someone's account. */
export async function onSanction(userId: string, level: number, reason: string) {
  await notifyMany([userId], { kind: "security", title: level >= 4 ? "Your account has been locked" : level === 3 ? "Your account is suspended (read-only)" : level === 2 ? "Some features are restricted on your account" : "You have received a warning", body: reason });
}

/** Online class scheduled, cancelled or live now: its students and their parents, plus staff for a whole-school lesson. */
export async function onOnlineClass(ctx: Ctx, c: { id: string; schoolId: string; title: string; startsAt: Date; audience: string }, what: "scheduled" | "live" | "cancelled", studentIds: string[]) {
  const at = c.startsAt.toLocaleString("en-GB", { timeZone: "Africa/Kampala", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const n = what === "live"
    ? { title: `${c.audience === "staff" ? "Staff meeting" : "Online class"} starting now: ${c.title}`, body: "The lesson is open. Join from Online classes.", href: `/online-classes/${c.id}` }
    : what === "cancelled"
      ? { title: `Online class cancelled: ${c.title}`, body: `It was set for ${at}.`, href: "/online-classes" }
      : { title: `Online class: ${c.title}`, body: `${at}, Kampala time.`, href: "/online-classes" };
  const staff = c.audience === "school" || c.audience === "staff" ? await schoolPeople(c.schoolId, ["institution_admin", "hod", "staff"]) : [];
  await notifyMany([...(await familyOf(studentIds)), ...staff], { kind: "school", topic: "learning", ...n }, { except: ctx.user.id });
}
