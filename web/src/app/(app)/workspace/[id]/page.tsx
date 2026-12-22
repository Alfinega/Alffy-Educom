import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { getFile, mayUseWorkspace, versionsOf } from "@/lib/workspace";
import { members } from "@/lib/people";
import { teachOptions } from "@/lib/learning";
import { KIND_LABEL, type CodeContent, type DesignContent, type Slide } from "@/lib/workspace-rules";
import { errorMessage } from "@/lib/app-api";
import { QuickForm, RowAction } from "@/components/quick-form";
import { binWorkspace, restoreWorkspaceVersion, shareWorkspace, unshareWorkspace } from "../actions";
import { DocEditor, SheetEditor, SlidesEditor } from "./editors";
import { CodeEditor, DesignEditor } from "./code-design";

export const metadata: Metadata = { title: "File" };
const when = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala" }).format(d);

export default async function WorkspaceFile({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireCtx();
  if (!mayUseWorkspace(ctx)) redirect("/dashboard");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  let f: Awaited<ReturnType<typeof getFile>>;
  try { f = await getFile(ctx, id); } catch (e) { return <div className="space-y-2"><Link href="/workspace" className="text-sm text-stone-500">← Office</Link><p>{errorMessage(e)}</p></div>; }
  const canEdit = f.role !== "view" && !f.trashed;
  const common = { id: f.id, title: f.title, version: f.version, canEdit };
  const c = f.content as Record<string, unknown>;
  const owner = f.role === "owner";
  const [versions, people, classes] = await Promise.all([
    versionsOf(ctx, id),
    owner ? members(ctx.school.id) : Promise.resolve(new Map()),
    owner && ctx.perms.has("learning.teach") ? teachOptions(ctx).then((o) => [...new Map(o.pairs.map((p) => [p.streamId, o.streamName(p.streamId)])).entries()]) : Promise.resolve([] as [string, string][]),
  ]);
  const who = [...classes.map(([sid, name]) => ({ value: `s:${sid}`, label: `${name} (whole class)` })), ...[...people.values()].filter((p) => p.userId !== ctx.user.id).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 1000).map((p) => ({ value: `u:${p.userId}`, label: p.name }))];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><Link href="/workspace" className="text-sm text-stone-500">← Office</Link>
        <span className="muted text-sm">{KIND_LABEL[f.kind]}{f.role === "view" ? " · you can read" : f.role === "edit" ? " · you can edit" : ""}{f.trashed ? " · in the bin" : ""}</span></div>
      {!canEdit && <h1 className="h1">{f.title}</h1>}
      {f.kind === "doc" && <DocEditor {...common} markdown={String(c.markdown ?? "")} />}
      {f.kind === "sheet" && <SheetEditor {...common} cells={(c.cells as string[][]) ?? []} />}
      {f.kind === "slides" && <SlidesEditor {...common} slides={(c.slides as Slide[]) ?? []} />}
      {f.kind === "code" && <CodeEditor {...common} ownerName={f.ownerName} mine={owner} code={c as CodeContent} />}
      {f.kind === "design" && <DesignEditor {...common} ownerName={f.ownerName} mine={owner} design={c as DesignContent} />}

      {owner && (
        <section className="space-y-2">
          <h2 className="h2">Sharing</h2>
          {f.shares.length ? <ul className="space-y-1 text-sm">{f.shares.map((x) => <li key={x.id} className="flex items-center gap-2">{x.name}: {x.role === "edit" ? "can edit" : "can read"} <RowAction action={unshareWorkspace} hidden={{ id: f.id, shareId: x.id }} label="Stop sharing" /></li>)}</ul> : <p className="muted text-sm">Only you can open this file.</p>}
          {!f.trashed && <QuickForm action={shareWorkspace} title="Share" cols={3} submit="Share" hidden={{ id: f.id }} fields={[
            { name: "who", label: "Person or class", type: "select", required: true, options: who },
            { name: "role", label: "They can", type: "select", required: true, options: [{ value: "view", label: "Read" }, { value: "edit", label: "Edit" }] },
          ]} />}
        </section>
      )}

      <details className="card"><summary className="cursor-pointer font-semibold">Earlier versions ({versions.length})</summary>
        {versions.length ? <ul className="mt-2 space-y-1 text-sm">{versions.map((v) => <li key={v.id} className="flex flex-wrap items-center gap-2">Version {v.version} · {v.title} · {v.savedByName} · {when(v.savedAt)} {canEdit && <RowAction action={restoreWorkspaceVersion} hidden={{ id: f.id, versionId: v.id }} label="Put back" />}</li>)}</ul> : <p className="muted mt-2 text-sm">No earlier versions yet.</p>}
      </details>
      {owner && <RowAction action={binWorkspace} hidden={{ id: f.id, trashed: f.trashed ? "0" : "1" }} label={f.trashed ? "Restore from the bin" : "Move to the bin"} />}
    </div>
  );
}
