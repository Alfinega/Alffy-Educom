"use client";
import { useState } from "react";
import { ActionForm, FieldError, Submit } from "@/components/action-form";
import { postAnnouncement, topUpCredits } from "./actions";

export function AnnouncementForm({ streams }: { streams: { id: string; label: string }[] }) {
  const [aud, setAud] = useState("all");
  const [body, setBody] = useState("");
  return (
    <ActionForm action={postAnnouncement} className="card space-y-3" resetOnSuccess>
      {(st) => (<>
        <h2 className="font-semibold">New announcement</h2>
        <div><label className="label" htmlFor="title">Title</label><input id="title" name="title" className="input" maxLength={120} required /><FieldError state={st} name="title" /></div>
        <div><label className="label" htmlFor="body">Message</label>
          <textarea id="body" name="body" className="input min-h-24" maxLength={2000} required value={body} onChange={(e) => setBody(e.target.value)} />
          <p className="text-xs text-stone-500">{body.length} characters · about {Math.max(1, Math.ceil((body.length + 40) / 160))} SMS credit(s) per recipient</p></div>
        <div className="flex flex-wrap gap-3">
          <div><label className="label">Audience</label>
            <select name="audience" value={aud} onChange={(e) => setAud(e.target.value)} className="input w-auto">
              <option value="all">Whole school</option><option value="staff">Staff</option><option value="parents">Parents</option><option value="students">Students</option><option value="stream">One class (its parents)</option>
            </select></div>
          {aud === "stream" && <div><label className="label">Class</label>
            <select name="streamId" className="input w-auto" required><option value="">Choose…</option>{streams.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
            <FieldError state={st} name="streamId" /></div>}
        </div>
        <div className="flex gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" name="sms" /> Also send by SMS</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="email" /> Also send by email</label>
        </div>
        <Submit>Post</Submit>
      </>)}
    </ActionForm>
  );
}

export function TopUp() {
  return (
    <ActionForm action={topUpCredits} className="flex items-end gap-2" resetOnSuccess>
      <div><label className="label">Add SMS credits</label><input name="credits" type="number" min={1} className="input w-32" required /></div>
      <Submit className="btn-secondary">Add</Submit>
    </ActionForm>
  );
}
