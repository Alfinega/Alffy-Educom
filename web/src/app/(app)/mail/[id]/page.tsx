import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { getMail, mayUseMail } from "@/lib/school-mail";
import { errorMessage } from "@/lib/app-api";
import { RowAction } from "@/components/quick-form";
import { deleteDraftAction, markUnreadAction, moveMailAction } from "../actions";

export const metadata: Metadata = { title: "Mail" };
const when = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala" }).format(d);

export default async function MailMessage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireCtx();
  if (!mayUseMail(ctx)) redirect("/dashboard");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  let t: Awaited<ReturnType<typeof getMail>>;
  try { t = await getMail(ctx, id); } catch (e) { return <div className="space-y-2"><Link href="/mail" className="text-sm text-stone-500">← Mail</Link><p>{errorMessage(e)}</p></div>; }
  if (t.draft) redirect(`/mail/new?draft=${id}`);
  const last = t.messages.find((m) => m.id === id) ?? t.messages.at(-1)!;
  const mineSent = last.fromId === ctx.user.id;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><Link href={`/mail?folder=${t.folder}`} className="text-sm text-stone-500">← Mail</Link>
        <span className="flex flex-wrap gap-2">
          <Link className="btn-secondary btn-sm" href={`/mail/new?reply=${id}`}>Reply</Link>
          {last.to.length + last.cc.length > 1 && <Link className="btn-secondary btn-sm" href={`/mail/new?reply=${id}&all=1`}>Reply to all</Link>}
          <Link className="btn-secondary btn-sm" href={`/mail/new?forward=${id}`}>Forward</Link>
          {!mineSent && t.folder !== "archive" && <RowAction action={moveMailAction} hidden={{ id, folder: "archive" }} label="Archive" />}
          {!mineSent && t.folder !== "inbox" && <RowAction action={moveMailAction} hidden={{ id, folder: "inbox" }} label="Move to inbox" />}
          {mineSent && t.folder === "trash" && <RowAction action={moveMailAction} hidden={{ id, folder: "sent" }} label="Back to Sent" />}
          {t.folder !== "trash" ? <RowAction action={moveMailAction} hidden={{ id, folder: "trash" }} label="Bin" /> : <RowAction action={moveMailAction} hidden={{ id, folder: "gone" }} label="Delete for me" />}
          {!mineSent && <RowAction action={markUnreadAction} hidden={{ id }} label="Mark unread" />}
        </span></div>
      <h1 className="h1">{t.subject}</h1>
      <ol className="space-y-3" data-testid="thread">{t.messages.map((m) => (
        <li key={m.id} className={`card space-y-2 ${m.id === id ? "" : "opacity-80"}`}>
          <div className="flex flex-wrap justify-between gap-2 text-sm"><span><b>{m.from}</b> to {m.to.map((x) => x.name).join(", ")}{m.cc.length ? `, cc ${m.cc.map((x) => x.name).join(", ")}` : ""}</span><span className="muted">{when(m.at)}</span></div>
          <div className="whitespace-pre-wrap break-words text-sm" data-testid="mail-body">{m.body}</div>
        </li>))}</ol>
      {t.draft && <RowAction action={deleteDraftAction} hidden={{ id }} label="Delete draft" />}
    </div>
  );
}
