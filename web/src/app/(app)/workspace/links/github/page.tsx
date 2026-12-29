import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { errorMessage } from "@/lib/app-api";
import { getFile, mayUseWorkspace } from "@/lib/workspace";
import { browse, repos } from "@/lib/office/links";
import { installUrl } from "@/lib/office/links-api";
import { cleanPath, repoOk, saveFormats } from "@/lib/office/links-rules";
import { QuickForm } from "@/components/quick-form";
import { fill, tMessage } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";
import { saveOut } from "../actions";
import { OpenRepoFile } from "../open-linked";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("My repositories") };
}
const OPENS = /\.(docx|xlsx|pptx|txt|md|html?|css|js)$/i;

/** The person's repositories and folders on GitHub: open a file, or, with `file`, choose where to save one (C-EDU-131). */
export default async function GitHubBrowse({ searchParams }: { searchParams: Promise<{ repo?: string; path?: string; file?: string }> }) {
  const { t } = await getT();
  const ctx = await requireCtx();
  if (!mayUseWorkspace(ctx)) redirect("/dashboard");
  const q = await searchParams, one = (v: unknown) => (typeof v === "string" ? v : "");
  const repo = repoOk(one(q.repo)) ? one(q.repo) : "", path = cleanPath(one(q.path)) ?? "", fileId = /^[0-9a-f-]{36}$/.test(one(q.file)) ? one(q.file) : "";
  const to = (r: string, p = "") => `/workspace/links/github?${new URLSearchParams({ ...(r ? { repo: r } : {}), ...(p ? { path: p } : {}), ...(fileId ? { file: fileId } : {}) })}`;
  let list: Awaited<ReturnType<typeof repos>> = [], entries: Awaited<ReturnType<typeof browse>> = [], file: Awaited<ReturnType<typeof getFile>> | null = null, problem = "";
  try { if (fileId) file = await getFile(ctx, fileId); if (repo) entries = await browse(ctx, repo, path); else list = await repos(ctx); } catch (e) { problem = errorMessage(e); }
  const crumbs = path.split("/").filter(Boolean);
  return (
    <div className="space-y-4">
      <Link href={file ? `/workspace/${file.id}` : "/workspace/links"} className="text-sm text-stone-500">{file ? t("← Back to the file") : t("← Linked accounts")}</Link>
      <h1 className="h1">{file ? fill(t("Save %s to GitHub"), file.title) : t("My repositories")}</h1>
      {problem ? <p role="alert" className="text-sm text-red-700">{tMessage(t, problem)}</p> : repo ? (
        <>
          <nav aria-label={t("Folder")} className="flex flex-wrap gap-1 text-sm"><Link className="underline" href={to("")}>{t("My repositories")}</Link> / <Link className="underline" href={to(repo)}>{repo}</Link>{crumbs.map((c, i) => <span key={i}> / <Link className="underline" href={to(repo, crumbs.slice(0, i + 1).join("/"))}>{c}</Link></span>)}</nav>
          {file && <QuickForm action={saveOut} title={t("Save in this folder")} cols={2} reset={false} submit={t("Save here")} hidden={{ fileId: file.id, provider: "github", repo, folder: path }} fields={[
            { name: "format", label: t("As"), type: "select", required: true, defaultValue: saveFormats("github", file.kind, file.content)[0], options: saveFormats("github", file.kind, file.content).map((f) => ({ value: f, label: `.${f}` })) },
            { name: "asNew", label: t("Save as a new copy"), type: "checkbox" },
          ]} />}
          <ul className="card divide-y divide-stone-100 p-0 text-sm">{entries.map((e) => (
            <li key={e.path} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">{e.type === "dir" ? <Link className="font-semibold underline" href={to(repo, e.path)}>{e.name}/</Link> : <span className="min-w-0 break-all">{e.name}</span>}{e.type === "file" && !file && OPENS.test(e.name) && <OpenRepoFile repo={repo} path={e.path} />}</li>
          ))}{!entries.length && <li className="muted px-3 py-2">{t("This folder is empty.")}</li>}</ul>
        </>
      ) : (
        <>
          <ul className="card divide-y divide-stone-100 p-0 text-sm">{list.filter((r) => !file || r.canPush).map((r) => <li key={r.name} className="flex flex-wrap items-center gap-2 px-3 py-2"><Link className="font-semibold underline" href={to(r.name)}>{r.name}</Link><span className="badge">{r.private ? t("Private") : t("Public")}</span></li>)}
            {!list.length && <li className="muted px-3 py-2">{t("EDUCOM can't see any repository yet. Choose the ones it may use on GitHub, then come back.")}</li>}</ul>
          {file && <p className="muted text-sm">{t("Anyone on the internet can read a file saved to a public repository.")}</p>}
          <a className="btn-secondary inline-block" href={installUrl()} target="_blank" rel="noopener noreferrer">{t("Choose repositories on GitHub")}</a>
        </>
      )}
    </div>
  );
}
