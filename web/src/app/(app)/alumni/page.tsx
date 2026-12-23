import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { QuickForm, RowAction } from "@/components/quick-form";
import { decideTranscript, requestTranscript, saveAlumnus } from "./actions";
import { getT } from "@/lib/i18n";
import { valueLabel } from "@/lib/i18n-format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Alumni") };
}

export default async function Alumni() {
  const { t } = await getT();
  const ctx = await requirePage("alumni.manage");
  const grads = await db.select({ st: s.students, a: s.alumni }).from(s.students).leftJoin(s.alumni, eq(s.alumni.studentId, s.students.id))
    .where(and(eq(s.students.schoolId, ctx.school.id), eq(s.students.status, "graduated"))).orderBy(s.students.lastName);
  const reqs = await db.select({ r: s.transcriptRequests, first: s.students.firstName, last: s.students.lastName }).from(s.transcriptRequests)
    .innerJoin(s.students, eq(s.students.id, s.transcriptRequests.studentId)).where(eq(s.transcriptRequests.schoolId, ctx.school.id)).orderBy(desc(s.transcriptRequests.createdAt));
  const opts = grads.map(({ st }) => ({ value: st.id, label: `${st.lastName}, ${st.firstName} (${st.studentNo})` }));
  return (
    <div className="space-y-6">
      <div><h1 className="h1">{t("Alumni")}</h1><p className="muted">{t("Students marked Graduated at promotion appear here automatically.")}</p></div>
      <div className="grid gap-4 lg:grid-cols-2">
        <QuickForm action={saveAlumnus} title={t("Update contact details")} cols={2} fields={[{ name: "studentId", label: t("Graduate"), type: "select", required: true, wide: true, options: opts }, { name: "email", label: t("Email"), type: "email" }, { name: "phone", label: t("Phone"), type: "tel" }, { name: "occupation", label: t("Occupation / university"), wide: true }, { name: "contactOk", label: t("Happy to be contacted about events"), type: "checkbox", defaultValue: 1 }]} />
        <QuickForm action={requestTranscript} title={t("Log a transcript request")} cols={1} fields={[{ name: "studentId", label: t("Graduate"), type: "select", required: true, options: opts }, { name: "purpose", label: t("Purpose"), required: true, placeholder: t("University admission, job application…") }]} />
      </div>
      <div className="card overflow-x-auto"><table className="table"><thead><tr><th>{t("Name")}</th><th>{t("Year")}</th><th>{t("Contact")}</th><th>{t("Now")}</th><th>{t("Events")}</th></tr></thead>
        <tbody>{grads.map(({ st, a }) => <tr key={st.id}><td className="font-medium"><Link href={`/students/${st.id}`}>{st.firstName} {st.lastName}</Link></td><td>{a?.graduatedYear ?? "—"}</td>
          <td className="text-xs">{[a?.email, a?.phone].filter(Boolean).join(" · ") || "—"}</td><td>{a?.occupation ?? "—"}</td><td>{a?.contactOk === false ? "No" : t("Yes")}</td></tr>)}</tbody></table>
        {!grads.length && <p className="muted">{t("No graduates yet. They appear after the final class is promoted.")}</p>}</div>
      {reqs.length > 0 && <div className="card"><h2 className="mb-2 font-semibold">{t("Transcript requests")}</h2><table className="table"><tbody>{reqs.map(({ r, first, last }) => <tr key={r.id}>
        <td>{first} {last}</td><td>{r.purpose}</td><td><span className="badge">{t(valueLabel(r.status))}</span></td>
        <td className="space-x-1">{r.status === "requested" && (<><Link className="btn-secondary btn-sm" href={`/reports/${r.studentId}`}>{t("Open results")}</Link><RowAction action={decideTranscript} hidden={{ id: r.id, status: "issued" }} label={t("Mark issued")} /><RowAction action={decideTranscript} hidden={{ id: r.id, status: "rejected" }} label={t("Reject")} /></>)}</td></tr>)}</tbody></table></div>}
    </div>
  );
}
