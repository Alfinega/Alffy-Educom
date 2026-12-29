import type { Metadata } from "next";
import { openHealth, openId } from "@/lib/pii";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { reportCrossSchool } from "@/lib/cross-school";
import { streamsOf, streamLabel, visibleStreamIds, termsOf, todayUG } from "@/lib/queries";
import { paidByInvoice, partsByInvoice } from "@/lib/fees";
import { PartsLine } from "@/components/parts-line";
import { formatUGX } from "@/lib/money";
import { recordConsentAnswers, setStudentIdentifiers, setStudentStatus } from "../actions";
import { QuickForm } from "@/components/quick-form";
import { idParam } from "@/lib/ids";
import { CONSENT_LABEL, consentFlags, consentStates, type ConsentField } from "@/lib/consent-rules";
import { consentForm, mayRecord, recordsOf, type ConsentForm } from "@/lib/consents";
import { ActionForm, Submit } from "@/components/action-form";
import { ConsentPicks, ConsentSummary } from "@/components/consent-questions";
import { BIO_SECTIONS, canSee, completeness, type BioAccess, type Store } from "@/lib/biodata-fields";
import { bioAccess, loadBio } from "@/lib/biodata";
import { audit } from "@/lib/audit";
import { openStarting } from "@/lib/pii";
import { signInName } from "@/lib/student-login-rules";
import { RowAction } from "@/components/quick-form";
import { resetStudentPassword } from "./biodata/login-actions";
import { holdFor } from "@/lib/safety-net";
import { eraseStudent, holdStudent, releaseStudentHold } from "../erasures/actions";
import { getT } from "@/lib/i18n";
import { getLoc } from "@/lib/i18n";
import { fill } from "@/lib/i18n-dict";
import { valueLabel } from "@/lib/i18n-format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Student record") };
}

const TABS = ["bio", "biodata", "family", "academics", "medical", "finance", "compliance"] as const;
const TAB_LABEL: Record<string, string> = { bio: "Bio & Admission", biodata: "Full biodata", family: "Family", academics: "Academics", medical: "Medical", finance: "Logistics & Finance", compliance: "Docs & Compliance" };

export default async function StudentPage({ params, searchParams }: PageProps<"/students/[id]">) {
  const { t } = await getT();
  const ctx = await requirePage("students.view");
  const id = idParam((await params).id);
  const sp = await searchParams;
  const tab = TABS.find((t) => t === sp.tab) ?? "bio";
  const st = await db.query.students.findFirst({ where: and(eq(s.students.id, id), eq(s.students.schoolId, ctx.school.id)) });
  if (!st) { await reportCrossSchool(ctx, "student", id, "the student page"); notFound(); }

  const [enrols, streams, visible] = await Promise.all([
    db.select({ e: s.enrolments, year: s.academicYears.name }).from(s.enrolments).innerJoin(s.academicYears, eq(s.academicYears.id, s.enrolments.yearId))
      .where(eq(s.enrolments.studentId, st.id)).orderBy(desc(s.academicYears.startsOn)),
    streamsOf(ctx.school.id),
    visibleStreamIds(ctx),
  ]);
  if (visible && !enrols.some((x) => visible.includes(x.e.streamId))) notFound(); // staff: own classes only
  const label = new Map(streams.map((x) => [x.id, streamLabel(x)]));
  const current = enrols[0];
  const access = bioAccess(ctx.perms);
  const bio = loadBio(st, access);
  const records = (await recordsOf([st.id])).get(st.id) ?? [];
  const flags = consentFlags(st.consents, records);
  const done = completeness(bio, access);
  // Looking at private biodata is logged (C-EDU-052).
  if (tab === "biodata" && access.private && Object.keys(bio.private).length) await audit(ctx, "students.private_viewed", "student", st.id, {});
  if (tab === "medical" && access.health && Object.keys(bio.health).length) await audit(ctx, "students.health_viewed", "student", st.id, {});

  return (
    <div className="space-y-6">
      {sp.enrolled && <p className="rounded-lg bg-brand-50 px-4 py-3 text-sm text-brand-700">{t("Enrolment complete. The student is now active and has a login: their username and starting password are under")}{" "}<Link className="underline" href="?tab=biodata">{t("Full biodata")}</Link>.</p>}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="h1">{st.firstName} {st.otherNames ? `${st.otherNames} ` : ""}{st.lastName}</h1>
          <p className="muted">{st.studentNo} · {st.admissionNo} · {current ? `${label.get(current.e.streamId) ?? "–"} (${current.year})` : t("Not enrolled")}</p>
          <div className="mt-2 flex items-center gap-2 text-xs" title={t("Biodata fields filled in, of those you can see")}>
            <div className="h-1.5 w-32 overflow-hidden rounded-full bg-stone-200"><div className="h-full bg-brand-600" style={{ width: `${done.pct}%` }} /></div>
            <Link href="?tab=biodata" className="muted underline">{fill(t("Biodata: %s complete (%s of %s)"), `${done.pct}%`, done.filled, done.total)}</Link>
          </div>
          {flags.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{flags.map((f) => <span key={f} className="badge bg-amber-100 text-amber-800">{t(f)}</span>)}</div>}
        </div>
        <div className="flex items-center gap-2">
          <span className="badge">{t(valueLabel(st.status))}</span>
          {ctx.perms.has("students.manage") && (
            <form action={setStudentStatus} className="flex gap-2">
              <input type="hidden" name="id" value={st.id} />
              <select name="status" defaultValue={st.status} className="input w-auto py-1 text-xs">
                <option value="active">{t("Active")}</option><option value="suspended">{t("Suspended")}</option><option value="withdrawn">{t("Withdrawn")}</option>
              </select>
              <button className="btn-secondary btn-sm">{t("Update")}</button>
            </form>
          )}
        </div>
      </div>
      <nav className="flex gap-1 overflow-x-auto border-b border-stone-200">
        {TABS.map((tb) => (
          <Link key={tb} href={`?tab=${tb}`} className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm ${tb === tab ? "border-brand-600 font-medium text-brand-700" : "border-transparent text-stone-500"}`}>{t(TAB_LABEL[tb])}</Link>
        ))}
      </nav>
      {tab === "bio" && <Bio st={st} enrols={enrols.map((x) => ({ year: x.year, stream: label.get(x.e.streamId) ?? "", status: x.e.status, admittedOn: x.e.admittedOn }))}  canEdit={ctx.perms.has("students.manage")} showNid={access.private} />}
      {tab === "biodata" && <Biodata st={st} bio={bio} access={access} canEdit={ctx.perms.has("students.manage")} />}
      {tab === "family" && <Family studentId={st.id} />}
      {tab === "academics" && <Academics studentId={st.id} schoolId={ctx.school.id} />}
      {tab === "medical" && (access.health ? <KV data={bio.health} empty={t("No medical information recorded.")} />
        : <div className="space-y-2"><KV data={{ allergies: openHealth(st.health).allergies ?? "" }} empty={t("No allergies recorded.")} /><p className="muted text-xs">{t("Only allergies are shown to teachers, for classroom safety. The full medical record is for the school's administrators and the sick bay.")}</p></div>)}
      {tab === "finance" && ctx.perms.has("fees.view") ? <Finance cur={ctx.school.currency} studentId={st.id} logistics={st.logistics} /> : tab === "finance" && <KV data={st.logistics as Record<string, string>} empty="" />}
      {tab === "compliance" && <ConsentTab st={st} records={records} form={mayRecord(ctx) ? consentForm(t, ctx.school) : null} />}
    </div>
  );
}

const FIELD_LABEL: Record<string, string> = Object.fromEntries([...BIO_SECTIONS.flatMap((x) => x.fields.map((f) => [f.key, f.label])), ["gender", "Gender"], ["dateOfBirth", "Date of birth"], ["nationality", "Nationality"], ["nationalId", "National ID / NIN"], ["joinedSchool", "First joined this school"], ["classJoinedIn", "Class joined in"], ["studentType", "Day or boarding"], ["previousSchool", "Previous school"], ["phone", "Student's phone"], ["house", "House"], ["bloodGroup", "Blood group"], ["allergies", "Allergies"], ["conditions", "Conditions"], ["medicines", "Medicines"]]);
const fieldLabel = (k: string) => FIELD_LABEL[k] ?? k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());

async function KV({ data, empty }: { data: Record<string, unknown>; empty: string }) {
  const { t } = await getT();
  const e = Object.entries(data).filter(([, v]) => v !== "" && v != null);
  return (
    <div className="card">
      {e.length ? (
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
          {e.map(([k, v]) => (<div key={k}><dt className="label">{t(fieldLabel(k))}</dt><dd className="text-sm">{typeof v === "string" && v.length < 30 ? t(valueLabel(v)) === valueLabel(v) ? v : t(valueLabel(v)) : String(v)}</dd></div>))}
        </dl>
      ) : <p className="muted">{empty}</p>}
    </div>
  );
}

async function Bio({ st, enrols, canEdit, showNid }: { st: typeof s.students.$inferSelect; enrols: { year: string; stream: string; status: string; admittedOn: string }[]; canEdit: boolean; showNid: boolean }) {
  const { t } = await getT();
  return (
    <div className="space-y-4">
      <KV empty="" data={{ gender: st.gender, dateOfBirth: st.dateOfBirth, nationality: st.nationality, ...(showNid ? { nationalId: openId(st.nationalId) } : {}), phone: st.phone, joinedSchool: st.joinedOn, classJoinedIn: st.entryClass, studentType: st.studentType, house: st.house, previousSchool: st.previousSchool, transferReason: st.transferReason }} />
      <div className="card space-y-2">
        <h2 className="font-semibold">{t("Learner numbers")}</h2>
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3 text-sm">
          <div><dt className="label">{t("LIN (Learner Identification Number)")}</dt><dd className="font-mono">{st.lin ?? "–"}</dd></div>
          <div><dt className="label">{t("UNEB index number")}</dt><dd className="font-mono">{st.unebIndexNo ?? "–"}</dd></div>
        </dl>
        {canEdit && (
          <details className="text-sm"><summary className="cursor-pointer">{t("Edit numbers")}</summary>
            <QuickForm action={setStudentIdentifiers} reset={false} hidden={{ id: st.id }} cols={2} submit={t("Save numbers")} fields={[
              { name: "lin", label: "LIN", defaultValue: st.lin ?? "" },
              { name: "unebIndexNo", label: t("UNEB index number (S3 and S4 candidates)"), defaultValue: st.unebIndexNo ?? "" },
            ]} />
          </details>
        )}
      </div>
      <div className="card p-0">
        <table className="table"><thead><tr><th>{t("Year")}</th><th>{t("Class")}</th><th>{t("Admitted")}</th><th>{t("Status")}</th></tr></thead>
          <tbody>{enrols.map((e) => <tr key={e.year}><td>{e.year}</td><td>{e.stream}</td><td>{e.admittedOn}</td><td>{t(valueLabel(e.status))}</td></tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}

async function Family({ studentId }: { studentId: string }) {
  const { t } = await getT();
  const rows = await db.select({ g: s.guardians, primary: s.studentGuardians.isPrimaryFeePayer }).from(s.studentGuardians)
    .innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId)).where(eq(s.studentGuardians.studentId, studentId));
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {rows.map(({ g, primary }) => (
        <div key={g.id} className="card text-sm">
          <div className="font-medium">{g.name} {primary && <span className="badge ml-2 bg-brand-100 text-brand-700">{t("Primary fee payer")}</span>}</div>
          <div className="muted">{g.relationship}{g.occupation ? ` · ${g.occupation}` : ""}</div>
          <div className="mt-2">{g.phone}{g.email ? ` · ${g.email}` : ""}</div>
          {g.userId && <div className="muted mt-1 text-xs">{t("Has a parent portal account")}</div>}
        </div>
      ))}
    </div>
  );
}

async function Academics({ studentId, schoolId }: { studentId: string; schoolId: string }) {
  const { t } = await getT();
  const [rows, terms] = await Promise.all([
    db.select({ a: s.assessments, subject: s.subjects.name }).from(s.assessments).innerJoin(s.subjects, eq(s.subjects.id, s.assessments.subjectId))
      .where(and(eq(s.assessments.studentId, studentId), eq(s.assessments.schoolId, schoolId))),
    termsOf(schoolId),
  ]);
  const byTerm = terms.map((tm) => ({ tm, rows: rows.filter((r) => r.a.termId === tm.id) })).filter((x) => x.rows.length);
  if (!byTerm.length) return <div className="card muted">{t("No results yet.")}</div>;
  return (
    <div className="space-y-4">
      {byTerm.map(({ tm, rows }) => (
        <div key={tm.id} className="card p-0">
          <div className="flex items-center justify-between px-4 pt-4">
            <h3 className="h2">{tm.name}, {tm.year}</h3>
            <Link className="text-sm text-brand-700 underline" href={`/reports/${studentId}?term=${tm.id}`}>{t("Report card")}</Link>
          </div>
          <table className="table mt-2"><thead><tr><th>{t("Subject")}</th><th>{t("Coursework")}</th><th>{t("Exam")}</th><th>{t("Total")}</th><th>{t("Grade")}</th><th>{t("Status")}</th></tr></thead>
            <tbody>{rows.map(({ a, subject }) => (
              <tr key={a.id}><td>{subject}</td><td>{a.coursework ?? "–"}</td><td>{a.exam ?? "–"}</td><td className="font-medium">{a.total ?? "–"}</td><td>{a.grade ?? "–"}</td><td><span className="badge">{t(a.status)}</span></td></tr>
            ))}</tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

async function Finance({ studentId, logistics, cur }: { studentId: string; logistics: typeof s.students.$inferSelect["logistics"]; cur: string }) {
  const { t } = await getT();
  const inv = await db.select({ i: s.invoices, term: s.terms.name }).from(s.invoices).innerJoin(s.terms, eq(s.terms.id, s.invoices.termId))
    .where(eq(s.invoices.studentId, studentId)).orderBy(desc(s.invoices.createdAt));
  const [paid, parts] = await Promise.all([paidByInvoice(inv.map((x) => x.i.id)), partsByInvoice(inv.map((x) => x.i.id))]);
  const today = todayUG();
  return (
    <div className="space-y-4">
      <KV empty="" data={logistics as Record<string, unknown>} />
      <div className="card p-0">
        <table className="table"><thead><tr><th>{t("Invoice")}</th><th>{t("Term")}</th><th>{t("Due")}</th><th>{t("Paid")}</th><th>{t("Balance")}</th><th>{t("Status")}</th></tr></thead>
          <tbody>{inv.map(({ i, term }) => {
            const due = i.amount - i.discount; const p = paid.get(i.id) ?? 0;
            return <tr key={i.id}><td className="font-mono text-xs">{i.number}</td><td>{term}</td><td>{formatUGX(due, cur)}</td><td>{formatUGX(p, cur)}</td><td className="font-medium">{formatUGX(due - p, cur)}</td><td><span className="badge">{t(valueLabel(i.status))}</span><PartsLine parts={parts.get(i.id)} paid={p} today={today} /></td></tr>;
          })}</tbody>
        </table>
      </div>
    </div>
  );
}

const STATUS: Record<string, string> = { missing: "Not answered yet", unconfirmed: "Recorded by the school, not yet confirmed by the parent", confirmed: "Confirmed by the parent", disputed: "The parent said no; the school has a request to answer" };
const VIA: Record<string, string> = { enrolment: "Enrolment form", add_user: "Add user", import: "Import", office: "School office", portal: "Parent portal", api: "Developer API" };

/** Where each consent question stands, a form for the office to write down a parent's answers, and the record of who answered and when (C-EDU-133). */
async function ConsentTab({ st, records, form }: { st: typeof s.students.$inferSelect; records: (typeof s.consentRecords.$inferSelect)[]; form: ConsentForm | null }) {
  const { t } = await getT();
  const loc = await getLoc();
  const states = consentStates(st.consents, records);
  const when = (d: Date) => d.toLocaleString(loc, { timeZone: "Africa/Kampala", dateStyle: "medium", timeStyle: "short" });
  const open = states.filter((x) => x.status !== "confirmed" && x.status !== "disputed").map((x) => x.field);
  return (
    <div className="space-y-4">
      <div className="card text-sm">
        <h2 className="mb-2 font-semibold">{t("Consents")}</h2>
        <ul className="space-y-2" data-testid="consent-states">{states.map((x) => (
          <li key={x.field}><span className="font-medium">{t(CONSENT_LABEL[x.field])}: {x.value === null ? t("Not answered yet") : x.value ? t("Yes") : t("No")}</span>
            {x.value !== null && <span className="block text-xs text-stone-500">{t(STATUS[x.status])}{x.at ? ` · ${x.by}, ${when(x.at)}` : ""}</span>}</li>
        ))}</ul>
        {st.consents?.givenBy && <p className="muted pt-2 text-xs">{fill(t("Given by %s on %s"), st.consents.givenBy, new Date(st.consents.givenAt).toLocaleDateString(loc))}</p>}
        <p className="muted pt-2 text-xs">{t("Parents answer and confirm these in their own portal, under Consents.")}</p>
        {records.length > 0 && <div className="mt-4 border-t border-stone-200 pt-3"><h3 className="mb-1 font-medium">{t("Who answered, and when")}</h3>
          <ul className="space-y-1 text-xs">{records.slice(0, 30).map((r) => <li key={r.id}>{when(r.createdAt)} · {t(VIA[r.via] ?? r.via)} · {r.source === "parent" ? fill(t("%s answered, signed in"), r.recordedByName) : fill(t("%s wrote down the answers of %s"), r.recordedByName, r.givenBy)}: {Object.entries(r.answers).map(([f, v]) => `${t(CONSENT_LABEL[f as ConsentField])}: ${v ? t("Yes") : t("No")}`).join("; ")}</li>)}</ul></div>}
        <ConsentHistory studentId={st.id} />
      </div>
      {form && open.length > 0 && (
        <details className="card"><summary className="cursor-pointer font-semibold">{t("Write down a parent's answers")}</summary>
          <div className="mt-3 space-y-3">
            <p className="muted text-sm">{t("Read the summary and the questions to the parent, or use the form they signed. Write down only what they answered, and leave the rest.")}</p>
            <ConsentSummary form={form} />
            <ActionForm action={recordConsentAnswers} className="space-y-3">
              <input type="hidden" name="id" value={st.id} />
              <ConsentPicks form={form} idPrefix="office" fields={open} blank />
              <div className="max-w-sm"><label className="label" htmlFor="consentBy">{t("Answered by (parent or guardian)")}</label><input id="consentBy" name="consentBy" className="input" required maxLength={120} /></div>
              <Submit>{t("Save these answers")}</Submit>
            </ActionForm>
          </div></details>
      )}
    </div>
  );
}

/** Every consent change parents made from the portal (C-EDU-029). */
async function ConsentHistory({ studentId }: { studentId: string }) {
  const { t } = await getT();
  const loc = await getLoc();
  const rows = await db.select().from(s.consentChanges).where(eq(s.consentChanges.studentId, studentId)).orderBy(desc(s.consentChanges.createdAt)).limit(50);
  if (!rows.length) return null;
  return (
    <div className="mt-4 border-t border-stone-200 pt-3">
      <h3 className="mb-1 font-medium">{t("Changes from the parent portal")}</h3>
      <ul className="space-y-1 text-xs">{rows.map((r) => (
        <li key={r.id}>{r.createdAt.toLocaleString(loc, { timeZone: "Africa/Kampala", dateStyle: "medium", timeStyle: "short" })}: {fill(t(r.value ? "%s gave: %s" : r.outcome === "request" ? "%s asked to withdraw: %s" : "%s withdrew: %s"), r.changedByName, t(CONSENT_LABEL[r.field as ConsentField]))}{r.outcome === "request" && <> (<Link className="text-brand-700 underline" href="/privacy">{t("data protection request")}</Link>)</>}</li>
      ))}</ul>
    </div>
  );
}

/** Every biodata section the person may see, with the student's login (C-EDU-052). */
async function Biodata({ st, bio, access, canEdit }: { st: typeof s.students.$inferSelect; bio: Record<Store, Record<string, string>>; access: BioAccess; canEdit: boolean }) {
  const { t } = await getT();
  const u = st.userId ? await db.query.users.findFirst({ where: eq(s.users.id, st.userId) }) : null;
  const starting = u?.mustChangePassword ? openStarting(u.startingPassword) : null;
  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center justify-between gap-3 text-sm">
        <div>
          <h2 className="font-semibold">{t("Student login")}</h2>
          {u ? <p>{t("Signs in as")}{" "}<span className="font-mono">{signInName(u)}</span>{canEdit && (starting ? <>{" "}{t("· starting password")}{" "}<span className="font-mono">{starting}</span>{" "}{t("(not used yet)")}</> : u.mustChangePassword ? t(" · must choose a new password at next sign-in") : t(" · has chosen their own password"))}</p>
            : <p className="muted">{t("No login yet.")}</p>}
        </div>
        <div className="flex gap-2">
          {canEdit && u && <RowAction action={resetStudentPassword} hidden={{ id: st.id }} label={t("New starting password")} />}
          {canEdit && <Link href={`/students/${st.id}/biodata`} className="btn btn-sm">{t("Edit biodata")}</Link>}
        </div>
      </div>
      {BIO_SECTIONS.map((sec) => {
        const fields = sec.fields.filter((f) => canSee(f.store, access));
        if (!fields.length) return null;
        const filled = fields.filter((f) => bio[f.store][f.key]);
        return (
          <section key={sec.id} className="card">
            <h3 className="font-semibold">{t(sec.title)}</h3>
            {filled.length ? (
              <dl className="mt-2 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
                {filled.map((f) => <div key={f.key}><dt className="label">{t(f.label)}</dt><dd className="whitespace-pre-line">{bio[f.store][f.key]}</dd></div>)}
              </dl>
            ) : <p className="muted mt-1 text-sm">{t("Nothing recorded yet.")}</p>}
          </section>
        );
      })}
      {(!access.private || !access.health) && <p className="muted text-xs">{t("Some private or medical sections are hidden because your role can't see them.")}</p>}
      {access.private && <Privacy st={st} />}
    </div>
  );
}

/** Legal hold and erasure (C-EDU-055), for school admins. */
async function Privacy({ st }: { st: typeof s.students.$inferSelect }) {
  const { t } = await getT();
  const hold = await holdFor(st);
  if (st.deletedAt) return <div className="card text-sm">{t("This student is being erased. See")}{" "}<Link className="underline" href="/students/erasures">{t("Erasures")}</Link>.</div>;
  return (
    <section className="card space-y-3 text-sm">
      <h3 className="font-semibold">{t("Legal hold and erasure")}</h3>
      {hold ? (
        <div className="space-y-2"><p>{t("A legal hold stands")}{hold.caseRef ? ` (${hold.caseRef})` : ""}: {hold.reason}{t(". The record can't be erased while it stands.")}</p>
          {hold.scope === "student" && hold.schoolId === st.schoolId && <RowAction action={releaseStudentHold} hidden={{ id: hold.id }} label={t("Release the hold")} />}</div>
      ) : (
        <details><summary className="cursor-pointer">{t("Place a legal hold")}</summary>
          <QuickForm action={holdStudent} hidden={{ studentId: st.id }} cols={2} submit={t("Place hold")} fields={[{ name: "reason", label: t("Why (a dispute, an investigation, a court order)") }, { name: "caseRef", label: t("Case or file reference (optional)") }]} />
        </details>
      )}
      {!hold && (
        <details><summary className="cursor-pointer text-red-700">{t("Erase this student's personal data")}</summary>
          <p className="muted my-2 text-xs">{t("The student is hidden and signed out at once; their personal details are wiped after 30 days. Fees, payments and marks stay under \"Erased student\". Two admins can recover the record before then.")}</p>
          <QuickForm action={eraseStudent} hidden={{ studentId: st.id }} cols={3} submit={t("Erase")} fields={[{ name: "reason", label: t("Why (e.g. deletion request from the parent)") }, { name: "requestId", label: t("Data request ID (optional)") }, { name: "confirm", label: t("Type ERASE to confirm") }]} />
        </details>
      )}
    </section>
  );
}
