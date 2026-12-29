import "server-only";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { db, schema as s, type Tx } from "@/db";
import type { Ctx } from "./auth";
import { Forbidden } from "./auth";
import { audit } from "./audit";
import { UserError } from "./errors";
import { CONSENT_ASK, CONSENT_FIELDS, CONSENT_LABEL, CONSENT_NO, NOTICE_LINES, NOTICE_NO_POLICY, NOTICE_TITLE, NOTICE_VERSION, PRIVACY_POLICY_PATH, consentChange, consentStates, officeRefusal,
  type AnswerRecord, type Answers, type ConsentField } from "./consent-rules";
import { fill } from "./i18n-dict";
import { notifyMany, schoolPeople } from "./notify-events";
import { openHealth } from "./pii";
import { DEFAULT_REQUEST_DAYS, dueOn } from "./privacy-rules";
import { activeYear, streamLabel, streamsOf, todayUG, visibleStreamIds } from "./queries";

/* Parent consent (C-EDU-133), shared by the enrolment form, Add user, the import, the student's page, the parent portal and
   the developer API. consent_records keeps every set of answers, who gave it and when; students.consents holds what stands now. */

type Student = typeof s.students.$inferSelect;
type T = (en: string) => string;
export type Via = "enrolment" | "add_user" | "import" | "office" | "portal" | "api";
const RECORDERS = ["students.manage", "admissions.manage"] as const;
export const mayRecord = (ctx: Ctx) => RECORDERS.some((p) => ctx.perms.has(p));

/** Everything a consent form shows, in the reader's language. */
export function consentForm(t: T, school: Ctx["school"]) {
  const p = school.settings.privacy;
  return {
    title: t(NOTICE_TITLE), version: NOTICE_VERSION,
    lines: [...NOTICE_LINES.map((x) => t(x)), p?.dpoName ? fill(t("Who to ask: the school's data protection officer, %s, %s."), p.dpoName, p.dpoContact) : t("Who to ask: the school office.")],
    policy: PRIVACY_POLICY_PATH, noPolicy: t(NOTICE_NO_POLICY),
    questions: CONSENT_FIELDS.map((field) => ({ field, label: t(CONSENT_LABEL[field]), ask: t(CONSENT_ASK[field]), no: t(CONSENT_NO[field]) })),
    words: { yes: t("Yes"), no: t("No"), none: t("Not answered yet"), ifNo: t("If no:"), school: t("The school wrote down: %s"), policy: t("Read the full privacy policy") },
  };
}
export type ConsentForm = ReturnType<typeof consentForm>;

const EMPTY = { enrolment: null, dataPrivacy: null, media: null, crossBorderStorage: null, healthDetails: null, chatClasses: null } as const;

/** Keeps one set of answers written down by the school. Nothing is kept when nobody answered anything. */
export async function logSchoolAnswers(tx: Tx, ctx: { user: { id: string; name?: string }; school: { id: string } }, studentId: string, answers: Answers, givenBy: string, via: Via) {
  const given = Object.fromEntries(CONSENT_FIELDS.filter((f) => typeof answers[f] === "boolean").map((f) => [f, answers[f]])) as Record<string, boolean>;
  if (!Object.keys(given).length) return;
  const name = ctx.user.name ?? (await tx.query.users.findFirst({ where: eq(s.users.id, ctx.user.id), columns: { name: true } }))?.name ?? "School";
  await tx.insert(s.consentRecords).values({ schoolId: ctx.school.id, studentId, source: "school", via, answers: given, givenBy, noticeVersion: NOTICE_VERSION, recordedBy: ctx.user.id, recordedByName: name });
}

export async function recordsOf(studentIds: string[]) {
  const out = new Map<string, (typeof s.consentRecords.$inferSelect)[]>();
  if (!studentIds.length) return out;
  for (const r of await db.select().from(s.consentRecords).where(inArray(s.consentRecords.studentId, studentIds)).orderBy(desc(s.consentRecords.createdAt))) out.set(r.studentId, [...(out.get(r.studentId) ?? []), r]);
  return out;
}
export const statesOf = (st: Pick<Student, "consents">, records: AnswerRecord[] | undefined) => consentStates(st.consents, records ?? []);

/** A learner the office may see here, or an error. */
async function officeStudent(ctx: Ctx, id: string) {
  const st = await db.query.students.findFirst({ where: and(eq(s.students.id, id), eq(s.students.schoolId, ctx.school.id), isNull(s.students.deletedAt)) });
  if (!st) throw new UserError("Student not found.");
  const visible = await visibleStreamIds(ctx);
  if (visible) {
    const mine = await db.select({ streamId: s.enrolments.streamId }).from(s.enrolments).where(eq(s.enrolments.studentId, id));
    if (!mine.some((m) => visible.includes(m.streamId))) throw new UserError("Student not found.");
  }
  return st;
}
/** A parent's or guardian's own child, or an error. */
async function ownChild(ctx: Ctx, id: string) {
  const [row] = await db.select({ st: s.students, g: s.guardians }).from(s.studentGuardians)
    .innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId)).innerJoin(s.students, eq(s.students.id, s.studentGuardians.studentId))
    .where(and(eq(s.studentGuardians.studentId, id), eq(s.guardians.userId, ctx.user.id), eq(s.students.schoolId, ctx.school.id), isNull(s.students.deletedAt))).limit(1);
  if (!row) throw new UserError("This child isn't linked to your account.");
  return row;
}

/** The office writes down what a parent said on paper or in person. It reads as recorded by the school until the parent confirms it. */
export async function recordConsents(ctx: Ctx, studentId: string, v: { answers: Answers; givenBy: string }, via: Via = "office") {
  if (!mayRecord(ctx)) throw new Forbidden("Only staff who enrol students record consent.");
  const st0 = await officeStudent(ctx, studentId);
  const givenBy = v.givenBy.trim();
  const picked = CONSENT_FIELDS.filter((f) => typeof v.answers[f] === "boolean");
  if (!picked.length) throw new UserError("Pick at least one answer.");
  if (!givenBy || givenBy.length > 120) throw new UserError("Write the name of the parent or guardian who answered, in up to 120 characters.");
  const records = (await recordsOf([st0.id])).get(st0.id);
  const changed = await db.transaction(async (tx) => {
    const [st] = await tx.select().from(s.students).where(eq(s.students.id, st0.id)).for("update");
    const states = statesOf(st, records);
    for (const f of picked) {
      if (v.answers[f] === (st.consents?.[f] ?? null)) continue;
      const no = officeRefusal(f, v.answers[f]!, states.find((x) => x.field === f));
      if (no) throw new UserError(`${CONSENT_LABEL[f]}: ${no}`);
    }
    const changed = picked.filter((f) => v.answers[f] !== (st.consents?.[f] ?? null));
    if (changed.length) {
      // What was on record stays as it was; only the questions answered now are written.
      const base = st.consents ?? { ...EMPTY, givenBy, givenAt: new Date().toISOString() };
      await tx.update(s.students).set({ consents: { ...base, ...Object.fromEntries(changed.map((f) => [f, v.answers[f]!])) } }).where(eq(s.students.id, st.id));
    }
    await logSchoolAnswers(tx, ctx, st.id, Object.fromEntries(picked.map((f) => [f, v.answers[f]])), givenBy, via);
    await audit(ctx, "consent.record", "student", st.id, { fields: picked, changed, via }, tx);
    return changed;
  });
  return { changed };
}

/** A parent answers in their own account. This is the proof of consent: their account, the time, the answers and the summary they were shown. */
export async function answerConsents(ctx: Ctx, studentId: string, answers: Answers, o: { via?: Via; language?: string } = {}) {
  if (!ctx.perms.has("portal") || ctx.impersonation) throw new Forbidden("Only the parent or guardian answers these, in their own account.");
  const { g } = await ownChild(ctx, studentId);
  const picked = CONSENT_FIELDS.filter((f) => typeof answers[f] === "boolean");
  if (!picked.length) throw new UserError("Choose yes or no first.");
  const res = await db.transaction(async (tx) => {
    const [st] = await tx.select().from(s.students).where(eq(s.students.id, studentId)).for("update");
    const now: Record<string, boolean> = {}, asked: ConsentField[] = [], changed: ConsentField[] = [];
    let removeHealth = false;
    for (const f of picked) {
      const value = answers[f]!, cur = st.consents?.[f] ?? null;
      if (value === cur) continue;
      changed.push(f);
      // A no to something the record says yes to: some of these the school has to answer. Anything never answered is simply written down.
      if (cur === true && !value && consentChange(f, value) !== "set") { asked.push(f); continue; }
      if (f === "enrolment" && !value) { asked.push(f); continue; }
      now[f] = value;
      if (f === "healthDetails" && !value && Object.values(openHealth(st.health)).some(Boolean)) removeHealth = true;
    }
    if (Object.keys(now).length) await tx.update(s.students).set({ consents: { ...(st.consents ?? { ...EMPTY, givenBy: ctx.user.name, givenAt: new Date().toISOString() }), ...now } }).where(eq(s.students.id, st.id));
    let requestId: string | null = null;
    if (asked.length || removeHealth) {
      const received = todayUG(), days = ctx.school.settings.privacy?.requestDays ?? DEFAULT_REQUEST_DAYS;
      const said = [...asked.map((f) => (f === "enrolment" ? "Said they did not agree to the enrolment" : `Withdrew consent: ${CONSENT_LABEL[f]}`)), ...(removeHealth ? ["Said no to health details: remove the ones on record"] : [])];
      const [r] = await tx.insert(s.dataRequests).values({
        schoolId: ctx.school.id, requesterName: ctx.user.name, requesterContact: ctx.user.email, relation: "parent",
        aboutName: `${st.firstName} ${st.lastName} (${st.studentNo})`, kind: "objection", details: `From the parent portal. ${said.join(". ")}.`, receivedOn: received, dueOn: dueOn(received, days),
      }).returning();
      requestId = r.id;
    }
    if (changed.length) await tx.insert(s.consentChanges).values(changed.map((f) => ({
      schoolId: ctx.school.id, studentId: st.id, field: f, value: answers[f]!, outcome: asked.includes(f) ? "request" as const : "set" as const,
      requestId: asked.includes(f) || (removeHealth && f === "healthDetails") ? requestId : null, changedBy: ctx.user.id, changedByName: ctx.user.name })));
    await tx.insert(s.consentRecords).values({ schoolId: ctx.school.id, studentId: st.id, source: "parent", via: o.via ?? "portal", answers: Object.fromEntries(picked.map((f) => [f, answers[f]!])),
      givenBy: ctx.user.name, relationship: g.relationship, noticeVersion: NOTICE_VERSION, language: o.language ?? null, recordedBy: ctx.user.id, recordedByName: ctx.user.name });
    await audit(ctx, "consent.confirm", "student", st.id, { answered: picked, changed, requested: asked, removeHealth, notice: NOTICE_VERSION }, tx);
    return { st, changed, asked, requestId };
  });
  if (res.changed.length) {
    const name = `${res.st.firstName} ${res.st.lastName}`, one = res.changed.length === 1 ? answers[res.changed[0]] : null;
    await notifyMany(await schoolPeople(ctx.school.id, ["institution_admin"]), {
      kind: "school", title: res.requestId ? `Consent request: ${name}` : one === false ? `Consent withdrawn: ${name}` : one ? `Consent given: ${name}` : `Consents answered: ${name}`,
      body: `${res.changed.map((f) => CONSENT_LABEL[f]).join(", ")}${res.requestId ? ". Recorded as a data protection request to answer." : ""}`,
      href: res.requestId ? "/privacy" : `/students/${res.st.id}?tab=compliance`,
    }, { except: ctx.user.id });
  }
  return { changed: res.changed, requested: res.asked };
}

/** One learner's answers, for staff who may see the learner or the learner's own parent. */
export async function consentsOf(ctx: Ctx, studentId: string) {
  const st = ctx.perms.has("students.view") ? await officeStudent(ctx, studentId) : ctx.perms.has("portal") ? (await ownChild(ctx, studentId)).st : null;
  if (!st) throw new Forbidden("You can't see this learner's consents.");
  const records = (await recordsOf([st.id])).get(st.id) ?? [];
  return { st, records, states: statesOf(st, records) };
}

export type Need = "missing" | "unconfirmed";
/** The school's active learners and where their consents stand, for the office. */
export async function schoolConsents(ctx: Ctx, o: { need?: Need | null; streamId?: string | null; limit?: number; offset?: number } = {}) {
  if (!mayRecord(ctx)) throw new Forbidden("Only staff who enrol students see the school's consents.");
  const [year, streams, visible] = await Promise.all([activeYear(ctx.school.id), streamsOf(ctx.school.id), visibleStreamIds(ctx)]);
  const rows = year ? await db.select({ st: { id: s.students.id, firstName: s.students.firstName, lastName: s.students.lastName, studentNo: s.students.studentNo, consents: s.students.consents }, streamId: s.enrolments.streamId })
    .from(s.enrolments).innerJoin(s.students, eq(s.students.id, s.enrolments.studentId))
    .where(and(eq(s.enrolments.schoolId, ctx.school.id), eq(s.enrolments.yearId, year.id), eq(s.enrolments.status, "active"), isNull(s.students.deletedAt), o.streamId ? eq(s.enrolments.streamId, o.streamId) : undefined))
    .orderBy(asc(s.students.lastName), asc(s.students.firstName)) : [];
  const mine = rows.filter((r) => !visible || visible.includes(r.streamId));
  const recs = await recordsOf(mine.map((r) => r.st.id)), label = new Map(streams.map((x) => [x.id, streamLabel(x)]));
  const all = mine.map((r) => { const states = statesOf(r.st, recs.get(r.st.id)); return { ...r.st, streamId: r.streamId, className: label.get(r.streamId) ?? "", states, missing: states.some((x) => x.status === "missing"), unconfirmed: states.some((x) => x.status === "unconfirmed") }; });
  const picked = o.need === "missing" ? all.filter((x) => x.missing) : o.need === "unconfirmed" ? all.filter((x) => x.unconfirmed) : all;
  return { total: picked.length, counts: { learners: all.length, missing: all.filter((x) => x.missing).length, unconfirmed: all.filter((x) => x.unconfirmed).length }, rows: picked.slice(o.offset ?? 0, (o.offset ?? 0) + (o.limit ?? 200)) };
}

/** Whether this account belongs to a learner whose parent said no to chat and live classes. */
export async function chatRefused(schoolId: string, userIds: string[]) {
  if (!userIds.length) return new Set<string>();
  const rows = await db.select({ u: s.students.userId, c: s.students.consents }).from(s.students).where(and(eq(s.students.schoolId, schoolId), inArray(s.students.userId, userIds)));
  return new Set(rows.filter((r) => r.u && r.c?.chatClasses === false).map((r) => r.u!));
}
