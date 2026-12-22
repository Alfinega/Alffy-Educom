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
import { setStudentIdentifiers, setStudentStatus } from "../actions";
import { QuickForm } from "@/components/quick-form";
import { idParam } from "@/lib/ids";
import { CONSENT_LABEL, consentFlags, type ConsentField } from "@/lib/consent-rules";
import { BIO_SECTIONS, canSee, completeness, type BioAccess, type Store } from "@/lib/biodata-fields";
import { bioAccess, loadBio } from "@/lib/biodata";
import { audit } from "@/lib/audit";
import { openStarting } from "@/lib/pii";
import { signInName } from "@/lib/student-login-rules";
import { RowAction } from "@/components/quick-form";
import { resetStudentPassword } from "./biodata/login-actions";
import { holdFor } from "@/lib/safety-net";
import { eraseStudent, holdStudent, releaseStudentHold } from "../erasures/actions";

export const metadata: Metadata = { title: "Student record" };

const TABS = ["bio", "biodata", "family", "academics", "medical", "finance", "compliance"] as const;
const TAB_LABEL = { bio: "Bio & Admission", biodata: "Full biodata", family: "Family", academics: "Academics", medical: "Medical", finance: "Logistics & Finance", compliance: "Docs & Compliance" };

export default async function StudentPage({ params, searchParams }: PageProps<"/students/[id]">) {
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
  const done = completeness(bio, access);
  // Looking at private biodata is logged (C-EDU-052).
  if (tab === "biodata" && access.private && Object.keys(bio.private).length) await audit(ctx, "students.private_viewed", "student", st.id, {});
  if (tab === "medical" && access.health && Object.keys(bio.health).length) await audit(ctx, "students.health_viewed", "student", st.id, {});

  return (
    <div className="space-y-6">
      {sp.enrolled && <p className="rounded-lg bg-brand-50 px-4 py-3 text-sm text-brand-700">Enrolment complete. The student is now active and has a login: their username and starting password are under <Link className="underline" href="?tab=biodata">Full biodata</Link>.</p>}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="h1">{st.firstName} {st.otherNames ? `${st.otherNames} ` : ""}{st.lastName}</h1>
          <p className="muted">{st.studentNo} · {st.admissionNo} · {current ? `${label.get(current.e.streamId)} (${current.year})` : "Not enrolled"}</p>
          <div className="mt-2 flex items-center gap-2 text-xs" title="Biodata fields filled in, of those you can see">
            <div className="h-1.5 w-32 overflow-hidden rounded-full bg-stone-200"><div className="h-full bg-brand-600" style={{ width: `${done.pct}%` }} /></div>
            <Link href="?tab=biodata" className="muted underline">Biodata {done.pct}% complete ({done.filled} of {done.total})</Link>
          </div>
          {consentFlags(st.consents).length > 0 && <div className="mt-1 flex flex-wrap gap-1">{consentFlags(st.consents).map((f) => <span key={f} className="badge bg-amber-100 text-amber-800">{f}</span>)}</div>}
        </div>
        <div className="flex items-center gap-2">
          <span className="badge capitalize">{st.status.replace("_", " ")}</span>
          {ctx.perms.has("students.manage") && (
            <form action={setStudentStatus} className="flex gap-2">
              <input type="hidden" name="id" value={st.id} />
              <select name="status" defaultValue={st.status} className="input w-auto py-1 text-xs">
                <option value="active">Active</option><option value="suspended">Suspended</option><option value="withdrawn">Withdrawn</option>
              </select>
              <button className="btn-secondary btn-sm">Update</button>
            </form>
          )}
        </div>
      </div>
      <nav className="flex gap-1 overflow-x-auto border-b border-stone-200">
        {TABS.map((t) => (
          <Link key={t} href={`?tab=${t}`} className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm ${t === tab ? "border-brand-600 font-medium text-brand-700" : "border-transparent text-stone-500"}`}>{TAB_LABEL[t]}</Link>
        ))}
      </nav>
      {tab === "bio" && <Bio st={st} enrols={enrols.map((x) => ({ year: x.year, stream: label.get(x.e.streamId) ?? "", status: x.e.status, admittedOn: x.e.admittedOn }))}  canEdit={ctx.perms.has("students.manage")} showNid={access.private} />}
      {tab === "biodata" && <Biodata st={st} bio={bio} access={access} canEdit={ctx.perms.has("students.manage")} />}
      {tab === "family" && <Family studentId={st.id} />}
      {tab === "academics" && <Academics studentId={st.id} schoolId={ctx.school.id} />}
      {tab === "medical" && (access.health ? <KV data={bio.health} empty="No medical information recorded." />
        : <div className="space-y-2"><KV data={{ allergies: openHealth(st.health).allergies ?? "" }} empty="No allergies recorded." /><p className="muted text-xs">Only allergies are shown to teachers, for classroom safety. The full medical record is for the school&apos;s administrators and the sick bay.</p></div>)}
      {tab === "finance" && ctx.perms.has("fees.view") ? <Finance cur={ctx.school.currency} studentId={st.id} logistics={st.logistics} /> : tab === "finance" && <KV data={st.logistics as Record<string, string>} empty="" />}
      {tab === "compliance" && (
        <div className="card text-sm">
          {st.consents ? (
            <ul className="space-y-1">
              {(["enrolment", "dataPrivacy", "media", "crossBorderStorage"] as const).map((k) => (
                <li key={k}>{st.consents![k] ? "✅" : "⛔"} {k.replace(/([A-Z])/g, " $1").toLowerCase()}</li>
              ))}
              <li className="muted pt-2">Given by {st.consents.givenBy} on {new Date(st.consents.givenAt).toLocaleDateString("en-UG")}</li>
            </ul>
          ) : <p className="muted">No consent recorded. The student stays in draft until consent is given.</p>}
          {tab === "compliance" && <ConsentHistory studentId={st.id} />}
        </div>
      )}
    </div>
  );
}

function KV({ data, empty }: { data: Record<string, unknown>; empty: string }) {
  const e = Object.entries(data).filter(([, v]) => v !== "" && v != null);
  return (
    <div className="card">
      {e.length ? (
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
          {e.map(([k, v]) => (<div key={k}><dt className="label capitalize">{k.replace(/([A-Z])/g, " $1")}</dt><dd className="text-sm">{String(v)}</dd></div>))}
        </dl>
      ) : <p className="muted">{empty}</p>}
    </div>
  );
}

function Bio({ st, enrols, canEdit, showNid }: { st: typeof s.students.$inferSelect; enrols: { year: string; stream: string; status: string; admittedOn: string }[]; canEdit: boolean; showNid: boolean }) {
  return (
    <div className="space-y-4">
      <KV empty="" data={{ gender: st.gender, dateOfBirth: st.dateOfBirth, nationality: st.nationality, ...(showNid ? { nationalId: openId(st.nationalId) } : {}), phone: st.phone, joinedSchool: st.joinedOn, classJoinedIn: st.entryClass, studentType: st.studentType, house: st.house, previousSchool: st.previousSchool, transferReason: st.transferReason }} />
      <div className="card space-y-2">
        <h2 className="font-semibold">Learner numbers</h2>
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3 text-sm">
          <div><dt className="label">LIN (Learner Identification Number)</dt><dd className="font-mono">{st.lin ?? "–"}</dd></div>
          <div><dt className="label">UNEB index number</dt><dd className="font-mono">{st.unebIndexNo ?? "–"}</dd></div>
        </dl>
        {canEdit && (
          <details className="text-sm"><summary className="cursor-pointer">Edit numbers</summary>
            <QuickForm action={setStudentIdentifiers} reset={false} hidden={{ id: st.id }} cols={2} submit="Save numbers" fields={[
              { name: "lin", label: "LIN", defaultValue: st.lin ?? "" },
              { name: "unebIndexNo", label: "UNEB index number (S3 and S4 candidates)", defaultValue: st.unebIndexNo ?? "" },
            ]} />
          </details>
        )}
      </div>
      <div className="card p-0">
        <table className="table"><thead><tr><th>Year</th><th>Class</th><th>Admitted</th><th>Status</th></tr></thead>
          <tbody>{enrols.map((e) => <tr key={e.year}><td>{e.year}</td><td>{e.stream}</td><td>{e.admittedOn}</td><td className="capitalize">{e.status}</td></tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}

async function Family({ studentId }: { studentId: string }) {
  const rows = await db.select({ g: s.guardians, primary: s.studentGuardians.isPrimaryFeePayer }).from(s.studentGuardians)
    .innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId)).where(eq(s.studentGuardians.studentId, studentId));
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {rows.map(({ g, primary }) => (
        <div key={g.id} className="card text-sm">
          <div className="font-medium">{g.name} {primary && <span className="badge ml-2 bg-brand-100 text-brand-700">Primary fee payer</span>}</div>
          <div className="muted">{g.relationship}{g.occupation ? ` · ${g.occupation}` : ""}</div>
          <div className="mt-2">{g.phone}{g.email ? ` · ${g.email}` : ""}</div>
          {g.userId && <div className="muted mt-1 text-xs">Has a parent portal account</div>}
        </div>
      ))}
    </div>
  );
}

async function Academics({ studentId, schoolId }: { studentId: string; schoolId: string }) {
  const [rows, terms] = await Promise.all([
    db.select({ a: s.assessments, subject: s.subjects.name }).from(s.assessments).innerJoin(s.subjects, eq(s.subjects.id, s.assessments.subjectId))
      .where(and(eq(s.assessments.studentId, studentId), eq(s.assessments.schoolId, schoolId))),
    termsOf(schoolId),
  ]);
  const byTerm = terms.map((t) => ({ t, rows: rows.filter((r) => r.a.termId === t.id) })).filter((x) => x.rows.length);
  if (!byTerm.length) return <div className="card muted">No results yet.</div>;
  return (
    <div className="space-y-4">
      {byTerm.map(({ t, rows }) => (
        <div key={t.id} className="card p-0">
          <div className="flex items-center justify-between px-4 pt-4">
            <h3 className="h2">{t.name}, {t.year}</h3>
            <Link className="text-sm text-brand-700 underline" href={`/reports/${studentId}?term=${t.id}`}>Report card</Link>
          </div>
          <table className="table mt-2"><thead><tr><th>Subject</th><th>Coursework</th><th>Exam</th><th>Total</th><th>Grade</th><th>Status</th></tr></thead>
            <tbody>{rows.map(({ a, subject }) => (
              <tr key={a.id}><td>{subject}</td><td>{a.coursework ?? "–"}</td><td>{a.exam ?? "–"}</td><td className="font-medium">{a.total ?? "–"}</td><td>{a.grade ?? "–"}</td><td><span className="badge">{a.status}</span></td></tr>
            ))}</tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

async function Finance({ studentId, logistics, cur }: { studentId: string; logistics: typeof s.students.$inferSelect["logistics"]; cur: string }) {
  const inv = await db.select({ i: s.invoices, term: s.terms.name }).from(s.invoices).innerJoin(s.terms, eq(s.terms.id, s.invoices.termId))
    .where(eq(s.invoices.studentId, studentId)).orderBy(desc(s.invoices.createdAt));
  const [paid, parts] = await Promise.all([paidByInvoice(inv.map((x) => x.i.id)), partsByInvoice(inv.map((x) => x.i.id))]);
  const today = todayUG();
  return (
    <div className="space-y-4">
      <KV empty="" data={logistics as Record<string, unknown>} />
      <div className="card p-0">
        <table className="table"><thead><tr><th>Invoice</th><th>Term</th><th>Due</th><th>Paid</th><th>Balance</th><th>Status</th></tr></thead>
          <tbody>{inv.map(({ i, term }) => {
            const due = i.amount - i.discount; const p = paid.get(i.id) ?? 0;
            return <tr key={i.id}><td className="font-mono text-xs">{i.number}</td><td>{term}</td><td>{formatUGX(due, cur)}</td><td>{formatUGX(p, cur)}</td><td className="font-medium">{formatUGX(due - p, cur)}</td><td><span className="badge">{i.status}</span><PartsLine parts={parts.get(i.id)} paid={p} today={today} /></td></tr>;
          })}</tbody>
        </table>
      </div>
    </div>
  );
}

/** Every consent change parents made from the portal (C-EDU-029). */
async function ConsentHistory({ studentId }: { studentId: string }) {
  const rows = await db.select().from(s.consentChanges).where(eq(s.consentChanges.studentId, studentId)).orderBy(desc(s.consentChanges.createdAt)).limit(50);
  if (!rows.length) return null;
  return (
    <div className="mt-4 border-t border-stone-200 pt-3">
      <h3 className="mb-1 font-medium">Changes from the parent portal</h3>
      <ul className="space-y-1 text-xs">{rows.map((r) => (
        <li key={r.id}>{r.createdAt.toLocaleString("en-GB", { timeZone: "Africa/Kampala", dateStyle: "medium", timeStyle: "short" })}: {r.changedByName} {r.value ? "gave" : r.outcome === "request" ? "asked to withdraw" : "withdrew"} {CONSENT_LABEL[r.field as ConsentField].toLowerCase()}{r.outcome === "request" && <> (<Link className="text-brand-700 underline" href="/privacy">data protection request</Link>)</>}</li>
      ))}</ul>
    </div>
  );
}

/** Every biodata section the person may see, with the student's login (C-EDU-052). */
async function Biodata({ st, bio, access, canEdit }: { st: typeof s.students.$inferSelect; bio: Record<Store, Record<string, string>>; access: BioAccess; canEdit: boolean }) {
  const u = st.userId ? await db.query.users.findFirst({ where: eq(s.users.id, st.userId) }) : null;
  const starting = u?.mustChangePassword ? openStarting(u.startingPassword) : null;
  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center justify-between gap-3 text-sm">
        <div>
          <h2 className="font-semibold">Student login</h2>
          {u ? <p>Signs in as <span className="font-mono">{signInName(u)}</span>{canEdit && (starting ? <> · starting password <span className="font-mono">{starting}</span> (not used yet)</> : u.mustChangePassword ? " · must choose a new password at next sign-in" : " · has chosen their own password")}</p>
            : <p className="muted">No login yet.</p>}
        </div>
        <div className="flex gap-2">
          {canEdit && u && <RowAction action={resetStudentPassword} hidden={{ id: st.id }} label="New starting password" />}
          {canEdit && <Link href={`/students/${st.id}/biodata`} className="btn btn-sm">Edit biodata</Link>}
        </div>
      </div>
      {BIO_SECTIONS.map((sec) => {
        const fields = sec.fields.filter((f) => canSee(f.store, access));
        if (!fields.length) return null;
        const filled = fields.filter((f) => bio[f.store][f.key]);
        return (
          <section key={sec.id} className="card">
            <h3 className="font-semibold">{sec.title}</h3>
            {filled.length ? (
              <dl className="mt-2 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
                {filled.map((f) => <div key={f.key}><dt className="label">{f.label}</dt><dd className="whitespace-pre-line">{bio[f.store][f.key]}</dd></div>)}
              </dl>
            ) : <p className="muted mt-1 text-sm">Nothing recorded yet.</p>}
          </section>
        );
      })}
      {(!access.private || !access.health) && <p className="muted text-xs">Some private or medical sections are hidden because your role can&apos;t see them.</p>}
      {access.private && <Privacy st={st} />}
    </div>
  );
}

/** Legal hold and erasure (C-EDU-055), for school admins. */
async function Privacy({ st }: { st: typeof s.students.$inferSelect }) {
  const hold = await holdFor(st);
  if (st.deletedAt) return <div className="card text-sm">This student is being erased. See <Link className="underline" href="/students/erasures">Erasures</Link>.</div>;
  return (
    <section className="card space-y-3 text-sm">
      <h3 className="font-semibold">Legal hold and erasure</h3>
      {hold ? (
        <div className="space-y-2"><p>A legal hold stands{hold.caseRef ? ` (${hold.caseRef})` : ""}: {hold.reason}. The record can&apos;t be erased while it stands.</p>
          {hold.scope === "student" && hold.schoolId === st.schoolId && <RowAction action={releaseStudentHold} hidden={{ id: hold.id }} label="Release the hold" />}</div>
      ) : (
        <details><summary className="cursor-pointer">Place a legal hold</summary>
          <QuickForm action={holdStudent} hidden={{ studentId: st.id }} cols={2} submit="Place hold" fields={[{ name: "reason", label: "Why (a dispute, an investigation, a court order)" }, { name: "caseRef", label: "Case or file reference (optional)" }]} />
        </details>
      )}
      {!hold && (
        <details><summary className="cursor-pointer text-red-700">Erase this student&apos;s personal data</summary>
          <p className="muted my-2 text-xs">The student is hidden and signed out at once; their personal details are wiped after 30 days. Fees, payments and marks stay under &quot;Erased student&quot;. Two admins can recover the record before then.</p>
          <QuickForm action={eraseStudent} hidden={{ studentId: st.id }} cols={3} submit="Erase" fields={[{ name: "reason", label: "Why (e.g. deletion request from the parent)" }, { name: "requestId", label: "Data request ID (optional)" }, { name: "confirm", label: "Type ERASE to confirm" }]} />
        </details>
      )}
    </section>
  );
}
