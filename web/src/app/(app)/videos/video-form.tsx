"use client";
import { ActionForm, Submit, type FormState } from "@/components/action-form";
import { useT } from "@/lib/i18n-client";

type Opt = { id: string; name: string };
/** Add or edit a video lesson (C-EDU-090). */
export function VideoForm({ action, classes, subjects, admin, video, submit, library, subjectId }: {
  action: (s: FormState, fd: FormData) => Promise<FormState>; classes: Opt[]; subjects: Opt[]; admin: boolean; submit: string;
  /** Set when the video comes from EDUCOM's library: the link is the library's, so there is no box for it. */
  library?: { id: string; title: string; description: string }; subjectId?: string;
  video?: { id: string; title: string; description: string; url: string; subjectId: string | null; classIds: string[]; wholeSchool: boolean; archived: boolean };
}) {
  const t = useT();
  return (
    <ActionForm action={action} className="card space-y-3">
      {video && <input type="hidden" name="id" value={video.id} />}
      {library && <input type="hidden" name="libraryVideoId" value={library.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="v-title">{t("Title")}</label><input id="v-title" name="title" className="input" required maxLength={200} defaultValue={video?.title ?? library?.title} placeholder={t("Photosynthesis explained")} /></div>
        {!library && <div><label className="label" htmlFor="v-url">{t("Video link")}</label><input id="v-url" name="url" className="input" required defaultValue={video?.url} placeholder="https://www.youtube.com/watch?v=…" /></div>}
        <div><label className="label" htmlFor="v-subject">{t("Subject")}</label><select id="v-subject" name="subjectId" className="input" defaultValue={video?.subjectId ?? subjectId ?? ""}><option value="">{t("None")}</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="v-desc">{t("What to look out for")}</label><textarea id="v-desc" name="description" className="input min-h-20" maxLength={4000} defaultValue={video?.description ?? library?.description} /></div>
      </div>
      <fieldset><legend className="label">{t("Classes")}</legend>
        {classes.length ? <div className="flex flex-wrap gap-3" data-testid="video-classes">{classes.map((c) => <label key={c.id} className="flex items-center gap-1 text-sm"><input type="checkbox" name="classIds" value={c.id} defaultChecked={video?.classIds.includes(c.id)} /> {c.name}</label>)}</div> : <p className="muted text-sm">{t("You don't teach any classes yet.")}</p>}
      </fieldset>
      <div className="flex flex-wrap gap-4 text-sm">
        {admin && <label className="flex items-center gap-2"><input type="checkbox" name="wholeSchool" defaultChecked={video?.wholeSchool} />{" "}{t("Whole school")}</label>}
        {video && <label className="flex items-center gap-2"><input type="checkbox" name="archived" defaultChecked={video.archived} />{" "}{t("Hidden from students")}</label>}
      </div>
      {!library && <p className="muted text-xs">{t("Paste a YouTube or Vimeo link, or a direct https link to an .mp4 or .webm file. Videos stay where they are; nothing is uploaded to EDUCOM.")}</p>}
      <Submit>{submit}</Submit>
    </ActionForm>
  );
}
