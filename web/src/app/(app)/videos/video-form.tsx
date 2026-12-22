"use client";
import { ActionForm, Submit, type FormState } from "@/components/action-form";

type Opt = { id: string; name: string };
/** Add or edit a video lesson (C-EDU-090). */
export function VideoForm({ action, classes, subjects, admin, video, submit }: {
  action: (s: FormState, fd: FormData) => Promise<FormState>; classes: Opt[]; subjects: Opt[]; admin: boolean; submit: string;
  video?: { id: string; title: string; description: string; url: string; subjectId: string | null; classIds: string[]; wholeSchool: boolean; archived: boolean };
}) {
  return (
    <ActionForm action={action} className="card space-y-3">
      {video && <input type="hidden" name="id" value={video.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="v-title">Title</label><input id="v-title" name="title" className="input" required maxLength={200} defaultValue={video?.title} placeholder="Photosynthesis explained" /></div>
        <div><label className="label" htmlFor="v-url">Video link</label><input id="v-url" name="url" className="input" required defaultValue={video?.url} placeholder="https://www.youtube.com/watch?v=…" /></div>
        <div><label className="label" htmlFor="v-subject">Subject</label><select id="v-subject" name="subjectId" className="input" defaultValue={video?.subjectId ?? ""}><option value="">None</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="v-desc">What to look out for</label><textarea id="v-desc" name="description" className="input min-h-20" maxLength={4000} defaultValue={video?.description} /></div>
      </div>
      <fieldset><legend className="label">Classes</legend>
        {classes.length ? <div className="flex flex-wrap gap-3" data-testid="video-classes">{classes.map((c) => <label key={c.id} className="flex items-center gap-1 text-sm"><input type="checkbox" name="classIds" value={c.id} defaultChecked={video?.classIds.includes(c.id)} /> {c.name}</label>)}</div> : <p className="muted text-sm">You don&apos;t teach any classes yet.</p>}
      </fieldset>
      <div className="flex flex-wrap gap-4 text-sm">
        {admin && <label className="flex items-center gap-2"><input type="checkbox" name="wholeSchool" defaultChecked={video?.wholeSchool} /> Whole school</label>}
        {video && <label className="flex items-center gap-2"><input type="checkbox" name="archived" defaultChecked={video.archived} /> Hidden from students</label>}
      </div>
      <p className="muted text-xs">Paste a YouTube or Vimeo link, or a direct https link to an .mp4 or .webm file. Videos stay where they are; nothing is uploaded to EDUCOM.</p>
      <Submit>{submit}</Submit>
    </ActionForm>
  );
}
