import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { db, schema as s } from "@/db";
import { eq } from "drizzle-orm";
import { assignableClasses, listVideos, mayUseVideos } from "@/lib/video-lessons";
import { VideoForm } from "./video-form";
import { addVideoAction } from "./actions";

export const metadata: Metadata = { title: "Video lessons" };

/** Video lessons from links (C-EDU-090). */
export default async function Videos({ searchParams }: { searchParams: Promise<{ subject?: string; mine?: string }> }) {
  const ctx = await requireCtx();
  if (!mayUseVideos(ctx)) redirect("/dashboard");
  const sp = await searchParams;
  const [all, classes] = await Promise.all([listVideos(ctx, { mine: sp.mine === "1" }), assignableClasses(ctx)]);
  const teach = classes.length > 0 || ctx.perms.has("settings.manage");
  const subjects = teach ? (await db.select({ id: s.subjects.id, name: s.subjects.name }).from(s.subjects).where(eq(s.subjects.schoolId, ctx.school.id))).sort((a, b) => a.name.localeCompare(b.name)) : [];
  const names = [...new Set(all.map((v) => v.subject).filter(Boolean))] as string[];
  const rows = sp.subject ? all.filter((v) => v.subject === sp.subject) : all;
  return (
    <div className="space-y-6">
      <div><h1 className="h1">Video lessons</h1><p className="muted">{teach ? "Share videos with the classes you teach and see who has watched them." : "Videos your teachers have shared with your class."}</p></div>
      {teach && <details className="space-y-2"><summary className="btn inline-block cursor-pointer">Add a video</summary>
        <VideoForm action={addVideoAction} classes={classes} subjects={subjects} admin={ctx.perms.has("settings.manage")} submit="Add video" /></details>}
      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Filter">
        <Link href="/videos" className={!sp.subject && !sp.mine ? "btn" : "btn-secondary"}>All</Link>
        {teach && <Link href="/videos?mine=1" className={sp.mine ? "btn" : "btn-secondary"}>Added by me</Link>}
        {names.map((n) => <Link key={n} href={`/videos?subject=${encodeURIComponent(n)}`} className={sp.subject === n ? "btn" : "btn-secondary"}>{n}</Link>)}
      </nav>
      {rows.length ? <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="video-list">{rows.map((v) => (
        <li key={v.id} className="card space-y-1"><Link href={`/videos/${v.id}`} className="font-semibold underline">{v.title}</Link>
          <p className="muted text-sm">{[v.subject, v.wholeSchool ? "Whole school" : v.classes.map((c) => c.name).join(", "), v.owner].filter(Boolean).join(" · ")}</p>
          <p className="text-sm">{v.state === "watched" ? "Watched" : v.state === "started" ? `Started · ${v.progress}%` : "Not started"}{v.archived ? " · hidden from students" : ""}</p>
        </li>))}</ul> : <p className="muted">No videos yet.</p>}
    </div>
  );
}
