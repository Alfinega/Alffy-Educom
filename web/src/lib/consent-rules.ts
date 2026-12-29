/* Parent consent (Uganda Data Protection and Privacy Act 2019): the questions, what a parent or guardian can change
   themselves, what goes to the school as a request, and whether a parent has confirmed what the school recorded.
   Pure rules, unit-tested without a database. The wording of the questions and the summary is for a lawyer to check (R-EDU-095). */

export const CONSENT_FIELDS = ["enrolment", "dataPrivacy", "crossBorderStorage", "healthDetails", "chatClasses", "media"] as const;
export type ConsentField = (typeof CONSENT_FIELDS)[number];
/** true: yes. false: no. null: nobody has answered, which is never read as a yes. */
export type Answer = boolean | null;
export type Answers = Partial<Record<ConsentField, Answer>>;
export const isConsentField = (v: unknown): v is ConsentField => (CONSENT_FIELDS as readonly unknown[]).includes(v);

export const CONSENT_LABEL: Record<ConsentField, string> = {
  enrolment: "Enrolment at the school",
  dataPrivacy: "The school keeping and using your child's records",
  crossBorderStorage: "Records kept in the United States",
  healthDetails: "Health details",
  chatClasses: "Chat and live classes",
  media: "Photos and videos of your child in school publications",
};

export const CONSENT_ASK: Record<ConsentField, string> = {
  enrolment: "Do you agree to your child being enrolled at this school?",
  dataPrivacy: "Do you agree to the school keeping and using your child's records in EDUCOM, as the summary says?",
  crossBorderStorage: "EDUCOM keeps every record on servers in the United States, not in Uganda. Do you agree to your child's records being kept there?",
  healthDetails: "May the school keep your child's health details in EDUCOM, such as allergies, conditions and medicines, so staff can look after them?",
  chatClasses: "May your child use chat and join live classes in EDUCOM, where teachers and classmates can read their messages and may see and hear them?",
  media: "May the school use photos and videos of your child in school publications, in print and online?",
};

/** What a no means, shown beside the question before anyone answers. */
export const CONSENT_NO: Record<ConsentField, string> = {
  enrolment: "The school can't enrol your child. To end an enrolment that has started, contact the school office.",
  dataPrivacy: "The school can't enrol your child in EDUCOM. If it already keeps records, your no goes to the school as a request it must answer, because some records are needed by law.",
  crossBorderStorage: "Your no goes to the school as a request, and it must tell you what can be done. Your child can't use the AI workspace or link outside accounts.",
  healthDetails: "Staff can't add health details to EDUCOM, so tell the school office another way about any allergy or condition. Details already there go to the school as a request to remove them.",
  chatClasses: "Your child can't send chat messages or join live classes. Everything else still works.",
  media: "Your child's record tells staff not to publish photos or videos of them.",
};

/** The short summary parents read before they answer. Kept to what is true today; it stands in until the public privacy policy is published. */
export const NOTICE_VERSION = "2026-12-29";
/** Set this to the public page's address once the privacy policy is published; the form then links to it. */
export const PRIVACY_POLICY_PATH: string | null = null;
export const NOTICE_TITLE = "How your child's records are kept";
export const NOTICE_LINES = [
  "What is kept: details such as your child's name, date of birth, class, attendance, marks and fees, and your contact details.",
  "Why: to run the school, which means teaching, reports, fees, safety and messages to you.",
  "Who sees it: you, your child, and school staff as their job needs. EDUCOM's own staff see it only to run the service or help the school.",
  "Where: on servers in the United States. Companies that work for EDUCOM, such as those that send email and carry live classes, may handle some of it in other countries.",
  "Your rights: you can ask to see or correct the records, change an answer at any time, and complain to Uganda's Personal Data Protection Office.",
] as const;
export const NOTICE_NO_POLICY = "This is a short summary. EDUCOM's full privacy policy isn't published yet; it will be linked here when it is.";

/**
 * What happens when a parent changes an answer. "set" changes it straight away; "request" keeps the record as it is
 * and files a request with the school; "office" can't be done from the portal.
 */
export function consentChange(field: ConsentField, value: boolean): "set" | "request" | "office" {
  if (field === "enrolment") return "office";
  if (field === "media" || field === "healthDetails" || field === "chatClasses") return "set";
  // Giving consent back is always allowed straight away; withdrawing it goes to the school.
  return value ? "set" : "request";
}

/** Health details may be added unless a parent said no. */
export const mayKeepHealth = (c: Answers | null | undefined) => c?.healthDetails !== false;
export const HEALTH_NO = "The parent said no to keeping health details in EDUCOM, so new ones can't be added. They can change this under Consents in their portal.";
/** Chat and live classes are open to a learner unless a parent said no. */
export const mayChat = (c: Answers | null | undefined) => c?.chatClasses !== false;
export const CHAT_NO = "Your parent or guardian said no to chat and live classes. They can change this under Consents in their portal, or ask the school office.";
/** Sending a learner's words outside Uganda (AI, linked accounts): on a record that has answers, only a yes is a yes. */
export const refusesAbroad = (c: Answers | null | undefined) => !!c && c.crossBorderStorage !== true;

/* ---------- Has a parent confirmed it? ---------- */

/** One set of answers: what the school wrote down, or what a parent chose in their own portal. */
export type AnswerRecord = { source: "school" | "parent"; answers: Answers; recordedByName: string; createdAt: Date };
export type FieldState = { field: ConsentField; value: Answer; status: "missing" | "unconfirmed" | "confirmed" | "disputed"; by: string | null; at: Date | null };

/**
 * Where each question stands. "missing": nobody answered. "unconfirmed": recorded by the school, no parent has confirmed it.
 * "confirmed": the parent's own latest answer is the one on record. "disputed": the parent's latest answer differs from the record
 * (they said no and the school has a request to answer).
 */
export function consentStates(c: Answers | null | undefined, records: AnswerRecord[]): FieldState[] {
  const parents = records.filter((r) => r.source === "parent").sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return CONSENT_FIELDS.map((field) => {
    const value = c?.[field] ?? null;
    const last = parents.find((r) => typeof r.answers[field] === "boolean");
    const said = last?.answers[field];
    const status = last && said === value ? "confirmed" : last && said === false ? "disputed" : value === null ? "missing" : "unconfirmed";
    const mine = status === "confirmed" || status === "disputed";
    return { field, value, status, by: mine ? last!.recordedByName : null, at: mine ? last!.createdAt : null };
  });
}
/** The questions a parent still has to answer or confirm. */
export const toConfirm = (states: FieldState[]) => states.filter((x) => x.status === "missing" || x.status === "unconfirmed").map((x) => x.field);

/** Whether staff should see a warning on the student's record. */
export function consentFlags(c: Answers | null | undefined, records?: AnswerRecord[]): string[] {
  if (!c) return ["No consent recorded"];
  const out: string[] = [];
  if (c.media === false) out.push("No photos or videos");
  if (c.dataPrivacy === false) out.push("Records consent withdrawn");
  if (c.crossBorderStorage === false) out.push("Storage abroad not agreed");
  if (c.healthDetails === false) out.push("No health details to be added");
  if (c.chatClasses === false) out.push("No chat or live classes");
  if (CONSENT_FIELDS.some((f) => c[f] == null)) out.push("Consent answers missing");
  if (records && consentStates(c, records).some((x) => x.status === "unconfirmed")) out.push("Not yet confirmed by the parent");
  return out;
}

/** Why the office can't write this answer down, or null. Staff never overturn a parent's own no, and never record a no to enrolment. */
export function officeRefusal(field: ConsentField, value: boolean, state: FieldState | undefined): string | null {
  if (field === "enrolment" && !value) return "To end an enrolment, change the student's status instead.";
  if (value && state && (state.status === "confirmed" || state.status === "disputed") && !(state.status === "confirmed" && state.value)) return "The parent said no to this in their own portal, so only they can change it to yes there.";
  return null;
}

/** yes, no or blank from a form or a spreadsheet, as an answer. */
export const answerOf = (v: unknown): Answer => (v === true || v === "yes" ? true : v === false || v === "no" ? false : null);
export const consentName = (f: ConsentField) => `consent${f[0].toUpperCase()}${f.slice(1)}`;
/** Reads the consent questions out of a form's fields. */
export const answersFrom = (o: Record<string, unknown>): Record<ConsentField, Answer> => Object.fromEntries(CONSENT_FIELDS.map((f) => [f, answerOf(o[consentName(f)])])) as Record<ConsentField, Answer>;

/* Under-13s (C-EDU-034, spec 12.3): a learner under 13 gets an EDUCOM sign-in only with a parent's data protection consent
   on record, and can't sign in while it is withdrawn. Age is counted on Kampala's date. */
export function ageOn(dateOfBirth: string, today: string): number {
  const [by, bm, bd] = dateOfBirth.slice(0, 10).split("-").map(Number);
  const [ty, tm, td] = today.slice(0, 10).split("-").map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

export function under13Problem(dateOfBirth: string | null | undefined, consents: { dataPrivacy?: boolean | null } | null | undefined, today: string): string | null {
  if (!dateOfBirth) return null;
  if (ageOn(dateOfBirth, today) >= 13) return null;
  if (consents?.dataPrivacy) return null;
  return "This learner is under 13, so they can have an EDUCOM sign-in only with a parent's data protection consent on record.";
}
