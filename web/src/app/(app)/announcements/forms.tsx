"use client";
import { useState } from "react";
import { ActionForm, FieldError, Submit } from "@/components/action-form";
import { postAnnouncement } from "./actions";
import { useT } from "@/lib/i18n-client";

export function AnnouncementForm({ streams }: { streams: { id: string; label: string }[] }) {
  const t = useT();
  const [aud, setAud] = useState("all");
  const [body, setBody] = useState("");
  return (
    <ActionForm action={postAnnouncement} className="card space-y-3" resetOnSuccess>
      {(st) => (<>
        <h2 className="font-semibold">{t("New announcement")}</h2>
        <div><label className="label" htmlFor="title">{t("Title")}</label><input id="title" name="title" className="input" maxLength={120} required /><FieldError state={st} name="title" /></div>
        <div><label className="label" htmlFor="body">{t("Message")}</label>
          <textarea id="body" name="body" className="input min-h-24" maxLength={2000} required value={body} onChange={(e) => setBody(e.target.value)} />
          <p className="text-xs text-stone-500">{body.length}{" "}{t("characters · about")}{" "}{Math.max(1, Math.ceil((body.length + 40) / 160))}{" "}{t("SMS credit(s) per recipient")}</p></div>
        <div className="flex flex-wrap gap-3">
          <div><label className="label">{t("Audience")}</label>
            <select name="audience" value={aud} onChange={(e) => setAud(e.target.value)} className="input w-auto">
              <option value="all">{t("Whole school")}</option><option value="staff">{t("Staff")}</option><option value="parents">{t("Parents")}</option><option value="students">{t("Students")}</option><option value="stream">{t("One class (its parents)")}</option>
            </select></div>
          {aud === "stream" && <div><label className="label">{t("Class")}</label>
            <select name="streamId" className="input w-auto" required><option value="">{t("Choose…")}</option>{streams.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
            <FieldError state={st} name="streamId" /></div>}
        </div>
        <div className="flex gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" name="sms" />{" "}{t("Also send by SMS")}</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="email" />{" "}{t("Also send by email")}</label>
        </div>
        <Submit>{t("Post")}</Submit>
      </>)}
    </ActionForm>
  );
}
