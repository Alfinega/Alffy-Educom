import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { requireCtx } from "@/lib/auth";
import { db, schema as s } from "@/db";
import { UserError } from "@/lib/errors";
import { assignableClasses, getVideo, mayUseVideos, videoReport } from "@/lib/video-lessons";
import { embedUrl, watchUrl } from "@/lib/video-rules";
import { RowAction } from "@/components/quick-form";
import { Player } from "../player";
import { VideoForm } from "../video-form";
import { deleteVideoAction, updateVideoAction } from "../actions";
import { getT } from "@/lib/i18n";
import { fill } from "@/lib/i18n-dict";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Video lesson") };
}
const when = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala" }).format(d);

export default async function VideoPage({ params }: { params: Promise<{ id: string }> }) {
  const { t } = await getT();
  const ctx = await requireCtx();
  if (!mayUseVideos(ctx)) redirect("/dashboard");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const v = await getVideo(ctx, id).catch((e) => { if (e instanceof UserError) return null; throw e; });
  if (!v) notFound();
  const staff = ctx.perms.has("learning.teach") || ctx.perms.has("settings.manage");
  const [report, classes, subjects] = staff ? await Promise.all([videoReport(ctx, id), v.editable ? assignableClasses(ctx) : [], v.editable ? db.select({ id: s.subjects.id, name: s.subjects.name }).from(s.subjects).where(eq(s.subjects.schoolId, ctx.school.id)) : []]) : [null, [], []];
  return (
    <div className="space-y-5">
      <p><Link href="/videos" className="underline text-sm">{t("All videos")}</Link></p>
      <div><h1 className="h1">{v.title}</h1><p className="muted text-sm">{[v.subject, v.wholeSchool ? "Whole school" : v.classes.map((c) => c.name).join(", "), `added by ${v.owner}`].filter(Boolean).join(" · ")}</p></div>
      {v.takenDown ? <p className="rounded-lg bg-amber-50 px-3 py-3 text-amber-900">{t("EDUCOM has taken this video down, so it no longer plays and learners can't see it. Choose another one from the library.")}</p> : <Player id={v.id} provider={v.source.provider} src={embedUrl(v.source)} initial={v.progress} initialState={v.state} />}
      {v.description && <p className="whitespace-pre-wrap" data-testid="video-description">{v.description}</p>}
      {v.credit && <p className="muted text-sm">{fill(t("From EDUCOM's library. Made by %s."), v.credit)}</p>}
      {!v.takenDown && <p className="muted text-xs">{t("If the video doesn't play here,")}{" "}<a className="underline" href={watchUrl(v.source)} target="_blank" rel="noopener noreferrer">{t("open it where it's hosted")}</a>.</p>}
      {report && <section className="space-y-2"><h2 className="h2">{t("Who has watched (")}{report.watched} of {report.total}{report.started ? `, ${report.started} started` : ""})</h2>
        {report.rows.length ? <div className="card overflow-x-auto p-0"><table className="table text-sm" data-testid="watch-report"><thead><tr><th>{t("Student")}</th><th>{t("Class")}</th><th>{t("Progress")}</th><th>{t("Last seen")}</th></tr></thead>
          <tbody>{report.rows.map((r) => <tr key={r.userId}><td>{r.name}</td><td>{r.className}</td><td>{r.state === "watched" ? t("Watched") : r.state === "started" ? `${r.progress}%` : t("Not started")}</td><td>{r.lastAt ? when(r.lastAt) : ""}</td></tr>)}</tbody></table></div>
          : <p className="muted text-sm">{t("No students with accounts in these classes yet.")}</p>}
      </section>}
      {v.editable && <section className="space-y-2"><h2 className="h2">{t("Change this video")}</h2>
        <VideoForm action={updateVideoAction} classes={[...classes, ...v.classes.filter((c) => !classes.some((x) => x.id === c.id))]} subjects={subjects} admin={ctx.perms.has("settings.manage")} submit={t("Save")} library={v.libraryVideoId ? { id: v.libraryVideoId, title: v.title, description: v.description } : undefined}
          video={{ id: v.id, title: v.title, description: v.description, url: v.libraryVideoId ? "" : watchUrl(v.source), subjectId: v.subjectId, classIds: v.classes.map((c) => c.id), wholeSchool: v.wholeSchool, archived: v.archived }} />
        <RowAction action={deleteVideoAction} hidden={{ id: v.id }} label={t("Delete video")} /></section>}
    </div>
  );
}
