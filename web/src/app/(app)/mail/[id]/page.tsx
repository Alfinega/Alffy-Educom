import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { getMail, mayUseMail } from "@/lib/school-mail";
import { errorMessage } from "@/lib/app-api";
import { RowAction } from "@/components/quick-form";
import { deleteDraftAction, markUnreadAction, moveMailAction } from "../actions";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Mail") };
}
const when = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala" }).format(d);

export default async function MailMessage({ params }: { params: Promise<{ id: string }> }) {
  const { t } = await getT();
  const ctx = await requireCtx();
  if (!mayUseMail(ctx)) redirect("/dashboard");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  let tv: Awaited<ReturnType<typeof getMail>>;
  try { tv = await getMail(ctx, id); } catch (e) { return <div className="space-y-2"><Link href="/mail" className="text-sm text-stone-500">{t("← Mail")}</Link><p>{errorMessage(e)}</p></div>; }
  if (tv.draft) redirect(`/mail/new?draft=${id}`);
  const last = tv.messages.find((m) => m.id === id) ?? tv.messages.at(-1)!;
  const mineSent = last.fromId === ctx.user.id;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><Link href={`/mail?folder=${tv.folder}`} className="text-sm text-stone-500">{t("← Mail")}</Link>
        <span className="flex flex-wrap gap-2">
          <Link className="btn-secondary btn-sm" href={`/mail/new?reply=${id}`}>{t("Reply")}</Link>
          {last.to.length + last.cc.length > 1 && <Link className="btn-secondary btn-sm" href={`/mail/new?reply=${id}&all=1`}>{t("Reply to all")}</Link>}
          <Link className="btn-secondary btn-sm" href={`/mail/new?forward=${id}`}>{t("Forward")}</Link>
          {!mineSent && tv.folder !== "archive" && <RowAction action={moveMailAction} hidden={{ id, folder: "archive" }} label={t("Archive")} />}
          {!mineSent && tv.folder !== "inbox" && <RowAction action={moveMailAction} hidden={{ id, folder: "inbox" }} label={t("Move to inbox")} />}
          {mineSent && tv.folder === "trash" && <RowAction action={moveMailAction} hidden={{ id, folder: "sent" }} label={t("Back to Sent")} />}
          {tv.folder !== "trash" ? <RowAction action={moveMailAction} hidden={{ id, folder: "trash" }} label={t("Bin")} /> : <RowAction action={moveMailAction} hidden={{ id, folder: "gone" }} label={t("Delete for me")} />}
          {!mineSent && <RowAction action={markUnreadAction} hidden={{ id }} label={t("Mark unread")} />}
        </span></div>
      <h1 className="h1">{tv.subject}</h1>
      <ol className="space-y-3" data-testid="thread">{tv.messages.map((m) => (
        <li key={m.id} className={`card space-y-2 ${m.id === id ? "" : "opacity-80"}`}>
          <div className="flex flex-wrap justify-between gap-2 text-sm"><span><b>{m.from}</b> to {m.to.map((x) => x.name).join(", ")}{m.cc.length ? `, cc ${m.cc.map((x) => x.name).join(", ")}` : ""}</span><span className="muted">{when(m.at)}</span></div>
          <div className="whitespace-pre-wrap break-words text-sm" data-testid="mail-body">{m.body}</div>
        </li>))}</ol>
      {tv.draft && <RowAction action={deleteDraftAction} hidden={{ id }} label={t("Delete draft")} />}
    </div>
  );
}
