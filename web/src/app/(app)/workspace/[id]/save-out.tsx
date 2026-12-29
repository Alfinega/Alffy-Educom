import Link from "next/link";
import type { Ctx } from "@/lib/auth";
import type { getFile } from "@/lib/workspace";
import { anyConfigured } from "@/lib/office/links-api";
import { linkStatus, savedCopies } from "@/lib/office/links";
import { saveFormats } from "@/lib/office/links-rules";
import { QuickForm } from "@/components/quick-form";
import { fill } from "@/lib/i18n-dict";
import { getT } from "@/lib/i18n";
import { saveOut } from "../links/actions";

const when = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala" }).format(d);

/** Saves a copy to the person's own Drive or GitHub (C-EDU-131). Not shown until EDUCOM has the keys, or where this person may not link. */
export async function SaveOut({ ctx, file }: { ctx: Ctx; file: Awaited<ReturnType<typeof getFile>> }) {
  if (!anyConfigured()) return null;
  const [all, copies, { t }] = await Promise.all([linkStatus(ctx), savedCopies(ctx, file.id), getT()]);
  const can = all.filter((a) => !a.refusal), live = can.filter((a) => a.account && !a.ended);
  if (!can.length) return null;
  return (
    <section className="space-y-2" data-testid="save-out">
      <h2 className="h2">{t("Google Drive and GitHub")}</h2>
      {copies.length > 0 && <ul className="space-y-1 text-sm">{copies.map((c) => <li key={c.id}><a className="underline" href={c.url} target="_blank" rel="noopener noreferrer">{c.name}</a> · {c.provider === "google" ? "Google Drive" : "GitHub"} · {when(c.savedAt)}{c.fileVersion < file.version ? ` · ${t("older than this file")}` : ""}</li>)}</ul>}
      {!live.length && <p className="muted text-sm">{t("Save a copy to your own Google Drive or GitHub.")}{" "}<Link className="underline" href="/workspace/links">{t("Link an account")}</Link></p>}
      {live.some((a) => a.provider === "google") && <QuickForm action={saveOut} title={t("Save to Google Drive")} cols={2} reset={false} submit={t("Save to Google Drive")} hidden={{ fileId: file.id, provider: "google" }} fields={[
        { name: "format", label: t("As"), type: "select", required: true, defaultValue: saveFormats("google", file.kind, file.content)[0], options: saveFormats("google", file.kind, file.content).map((f) => ({ value: f, label: `.${f}` })) },
        { name: "asNew", label: t("Save as a new copy"), type: "checkbox" },
      ]} />}
      {live.some((a) => a.provider === "github") && <p><Link className="btn-secondary inline-block" href={`/workspace/links/github?file=${file.id}`}>{fill(t("Save to %s"), "GitHub")}</Link></p>}
    </section>
  );
}
