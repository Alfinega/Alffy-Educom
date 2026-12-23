import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { listFiles, mayUseWorkspace } from "@/lib/workspace";
import { KIND_LABEL } from "@/lib/workspace-rules";
import { QuickForm } from "@/components/quick-form";
import { newFile } from "./actions";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Office") };
}
const when = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala" }).format(d);

/** The office suite (C-EDU-084): documents, spreadsheets and slides, shared within the school. */
export default async function Workspace() {
  const { t } = await getT();
  const ctx = await requireCtx();
  if (!mayUseWorkspace(ctx)) redirect("/dashboard");
  const files = await listFiles(ctx);
  const mine = files.filter((f) => f.role === "owner" && !f.trashed), shared = files.filter((f) => f.role !== "owner"), bin = files.filter((f) => f.role === "owner" && f.trashed);
  const table = (rows: typeof files, who: boolean) => (
    <div className="card overflow-x-auto p-0"><table className="table text-sm"><thead><tr><th>{t("Name")}</th><th>{t("Kind")}</th>{who && <th>{t("Owner")}</th>}<th>{t("Changed")}</th>{who && <th>{t("You can")}</th>}</tr></thead>
      <tbody>{rows.map((f) => <tr key={f.id}><td><Link href={`/workspace/${f.id}`} className="underline">{f.title}</Link></td><td>{t(KIND_LABEL[f.kind] ?? f.kind)}</td>{who && <td>{f.owner}</td>}<td>{when(f.updatedAt)}</td>{who && <td>{f.role === "edit" ? t("Edit") : t("Read")}</td>}</tr>)}</tbody></table></div>
  );
  return (
    <div className="space-y-6">
      <div><h1 className="h1">{t("Office")}</h1><p className="muted">{t("Documents, spreadsheets, slides, code and designs. Share with people in the school or, for teachers, with a whole class. Every save keeps the earlier version.")}</p></div>
      <QuickForm action={newFile} title={t("New file")} cols={3} submit={t("Create")} fields={[
        { name: "kind", label: t("Kind"), type: "select", required: true, options: [{ value: "doc", label: t("Document") }, { value: "sheet", label: t("Spreadsheet") }, { value: "slides", label: t("Slides") }, { value: "code", label: t("Code (web page or JavaScript)") }, { value: "design", label: t("Design (poster, certificate, banner)") }] },
        { name: "title", label: t("Name"), required: true, placeholder: t("Term 1 scheme of work") },
      ]} />
      <section className="space-y-2"><h2 className="h2">{t("My files")}</h2>{mine.length ? table(mine, false) : <p className="muted text-sm">{t("No files yet.")}</p>}</section>
      <section className="space-y-2"><h2 className="h2">{t("Shared with me")}</h2>{shared.length ? table(shared, true) : <p className="muted text-sm">{t("Nothing shared with you yet.")}</p>}</section>
      {bin.length > 0 && <section className="space-y-2"><h2 className="h2">{t("Bin")}</h2>{table(bin, false)}</section>}
    </div>
  );
}
