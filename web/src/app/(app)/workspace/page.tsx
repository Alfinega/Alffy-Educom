import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { listFiles, mayUseWorkspace } from "@/lib/workspace";
import { KIND_LABEL } from "@/lib/workspace-rules";
import { QuickForm } from "@/components/quick-form";
import { newFile } from "./actions";

export const metadata: Metadata = { title: "Office" };
const when = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala" }).format(d);

/** The office suite (C-EDU-084): documents, spreadsheets and slides, shared within the school. */
export default async function Workspace() {
  const ctx = await requireCtx();
  if (!mayUseWorkspace(ctx)) redirect("/dashboard");
  const files = await listFiles(ctx);
  const mine = files.filter((f) => f.role === "owner" && !f.trashed), shared = files.filter((f) => f.role !== "owner"), bin = files.filter((f) => f.role === "owner" && f.trashed);
  const table = (rows: typeof files, who: boolean) => (
    <div className="card overflow-x-auto p-0"><table className="table text-sm"><thead><tr><th>Name</th><th>Kind</th>{who && <th>Owner</th>}<th>Changed</th>{who && <th>You can</th>}</tr></thead>
      <tbody>{rows.map((f) => <tr key={f.id}><td><Link href={`/workspace/${f.id}`} className="underline">{f.title}</Link></td><td>{KIND_LABEL[f.kind] ?? f.kind}</td>{who && <td>{f.owner}</td>}<td>{when(f.updatedAt)}</td>{who && <td>{f.role === "edit" ? "Edit" : "Read"}</td>}</tr>)}</tbody></table></div>
  );
  return (
    <div className="space-y-6">
      <div><h1 className="h1">Office</h1><p className="muted">Documents, spreadsheets, slides, code and designs. Share with people in the school or, for teachers, with a whole class. Every save keeps the earlier version.</p></div>
      <QuickForm action={newFile} title="New file" cols={3} submit="Create" fields={[
        { name: "kind", label: "Kind", type: "select", required: true, options: [{ value: "doc", label: "Document" }, { value: "sheet", label: "Spreadsheet" }, { value: "slides", label: "Slides" }, { value: "code", label: "Code (web page or JavaScript)" }, { value: "design", label: "Design (poster, certificate, banner)" }] },
        { name: "title", label: "Name", required: true, placeholder: "Term 1 scheme of work" },
      ]} />
      <section className="space-y-2"><h2 className="h2">My files</h2>{mine.length ? table(mine, false) : <p className="muted text-sm">No files yet.</p>}</section>
      <section className="space-y-2"><h2 className="h2">Shared with me</h2>{shared.length ? table(shared, true) : <p className="muted text-sm">Nothing shared with you yet.</p>}</section>
      {bin.length > 0 && <section className="space-y-2"><h2 className="h2">Bin</h2>{table(bin, false)}</section>}
    </div>
  );
}
