import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireCtx } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { getT } from "@/lib/i18n";
import { fill } from "@/lib/i18n-dict";
import { idParam } from "@/lib/ids";
import { libraryVideo } from "@/lib/video-library";
import { assignableClasses } from "@/lib/video-lessons";
import { embedUrl } from "@/lib/video-rules";
import { addVideoAction } from "../../actions";
import { VideoForm } from "../../video-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("EDUCOM's video library") };
}

/** One library video: watch it, then add it to a class (C-EDU-124). Watching here isn't recorded. */
export default async function LibraryVideo({ params }: { params: Promise<{ id: string }> }) {
  const { t } = await getT();
  const ctx = await requireCtx();
  if (!ctx.perms.has("learning.teach") && !ctx.perms.has("settings.manage")) redirect("/videos");
  const v = await libraryVideo(ctx, idParam((await params).id)).catch((e) => { if (e instanceof UserError) return null; throw e; });
  if (!v) notFound();
  const [classes, subjects] = await Promise.all([assignableClasses(ctx), db.select({ id: s.subjects.id, name: s.subjects.name }).from(s.subjects).where(eq(s.subjects.schoolId, ctx.school.id))]);
  return (
    <div className="space-y-5">
      <p><Link href="/videos/library" className="text-sm underline">{t("EDUCOM's video library")}</Link></p>
      <div><h1 className="h1">{v.title}</h1><p className="muted text-sm">{[v.subject, v.levels.join(", "), v.topic, fill(t("Made by %s"), v.credit)].filter(Boolean).join(" · ")}</p></div>
      {v.source.provider === "file" ? <video className="aspect-video w-full rounded-lg bg-black" controls preload="metadata" src={v.source.ref} />
        : <iframe className="aspect-video w-full rounded-lg bg-black" src={embedUrl(v.source)} title={v.title} allow="fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />}
      {v.description && <p className="whitespace-pre-wrap">{v.description}</p>}
      <section className="space-y-2"><h2 className="h2">{t("Add it to your classes")}</h2>
        <VideoForm action={addVideoAction} classes={classes} subjects={subjects} admin={ctx.perms.has("settings.manage")} submit={t("Add video")} library={v} subjectId={subjects.find((x) => x.name.toLowerCase() === v.subject.toLowerCase())?.id} /></section>
    </div>
  );
}
