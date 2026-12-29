import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm, Submit } from "@/components/action-form";
import { RowAction } from "@/components/quick-form";
import { requireCtx } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { fill } from "@/lib/i18n-dict";
import { manageLibrary } from "@/lib/video-library";
import { watchUrl } from "@/lib/video-rules";
import { deleteLibraryVideoAction, saveLibraryVideoAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Video library") };
}
type V = Awaited<ReturnType<typeof manageLibrary>>[number];

/** EDUCOM staff: the video library every school's teachers can use (C-EDU-124). */
export default async function PlatformVideos({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const { t } = await getT();
  const ctx = await requireCtx();
  if (ctx.user.systemRole !== "system_master" && ctx.user.systemRole !== "system_admin") redirect("/dashboard");
  const sp = (await searchParams).q, q = (typeof sp === "string" ? sp : "").trim().toLowerCase();
  const all = await manageLibrary(ctx), rows = all.filter((v) => !q || `${v.title} ${v.subject} ${v.topic} ${v.levels.join(" ")} ${v.credit}`.toLowerCase().includes(q));
  const form = (v?: V) => {
    const box = (name: string, label: string, value = "", o: { hint?: string; area?: boolean; max: number; optional?: boolean } = { max: 200 }) => (
      <div className={o.area ? "sm:col-span-2" : ""}><label className="label" htmlFor={`${name}-${v?.id ?? "new"}`}>{t(label)}</label>
        {o.area ? <textarea id={`${name}-${v?.id ?? "new"}`} name={name} className="input min-h-16" maxLength={o.max} required={!o.optional} defaultValue={value} /> : <input id={`${name}-${v?.id ?? "new"}`} name={name} className="input" maxLength={o.max} required={!o.optional} defaultValue={value} placeholder={o.hint} />}</div>);
    return (
      <ActionForm action={saveLibraryVideoAction} className="mt-3 space-y-3" resetOnSuccess={!v}>
        {v && <input type="hidden" name="id" value={v.id} />}
        <div className="grid gap-3 sm:grid-cols-2">
          {box("title", "Title", v?.title)}{box("url", "Video link", v ? watchUrl(v.source) : "", { max: 2000, hint: "https://www.youtube.com/watch?v=…" })}
          {box("subject", "Subject", v?.subject, { max: 80, hint: t("Biology") })}{box("levels", "Classes it suits", v?.levels.join(", "), { max: 300, hint: "S1, S2" })}
          {box("topic", "Topic", v?.topic, { max: 120, optional: true })}{box("credit", "Who made it (teachers see this)", v?.credit)}
          {box("rights", "Why EDUCOM may use it (only EDUCOM staff see this)", v?.rights, { max: 1000, area: true })}
          {box("description", "What to look out for", v?.description, { max: 4000, area: true, optional: true })}
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="published" defaultChecked={v?.published} className="accent-brand-600" />{t("Published: teachers in every school can see it")}</label>
        <Submit className={v ? "btn-secondary" : "btn"}>{v ? t("Save") : t("Add to the library")}</Submit>
      </ActionForm>
    );
  };
  return (
    <div className="space-y-6">
      <div><h1 className="h1">{t("Video library")}</h1><p className="muted">{t("EDUCOM's own videos for teachers in every school. Add only videos EDUCOM made or has permission to use. Unticking Published takes a video down in every class at once.")}</p></div>
      <details className="card"><summary className="cursor-pointer font-semibold">{t("Add a video")}</summary>{form()}</details>
      <form className="flex gap-2"><input name="q" type="search" defaultValue={q} maxLength={100} className="input max-w-sm" aria-label={t("Search")} /><button className="btn-secondary">{t("Search")}</button></form>
      {rows.length ? rows.map((v) => (
        <article key={v.id} className="card space-y-2 text-sm" data-testid="library-video">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-base font-semibold">{v.title} <span className={`badge ${v.published ? "bg-green-100 text-green-800" : ""}`}>{v.published ? t("Published") : t("Not published")}</span></h2>
            <p className="text-stone-600">{[v.subject, v.levels.join(", "), v.topic, v.credit].filter(Boolean).join(" · ")}</p><p className="text-stone-500">{fill(t("Added by teachers %s times"), v.used)}</p></div>
            {!v.used && <RowAction action={deleteLibraryVideoAction} hidden={{ id: v.id }} label={t("Delete")} className="btn-secondary btn-sm text-red-700" />}</div>
          <details><summary className="cursor-pointer">{t("Change")}</summary>{form(v)}</details>
        </article>)) : <p className="muted">{all.length ? t("No videos match. Try other words, or another subject or class.") : t("No videos in the library yet.")}</p>}
    </div>
  );
}
