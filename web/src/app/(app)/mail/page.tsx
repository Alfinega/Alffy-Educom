import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { listMail, mayUseMail, unreadCount } from "@/lib/school-mail";
import { FOLDERS, FOLDER_LABEL, type Folder } from "@/lib/mail-rules";

export const metadata: Metadata = { title: "Mail" };
const when = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala" }).format(d);

/** School mail inside EDUCOM (C-EDU-089). */
export default async function Mail({ searchParams }: { searchParams: Promise<{ folder?: string; q?: string }> }) {
  const ctx = await requireCtx();
  if (!mayUseMail(ctx)) redirect("/dashboard");
  const sp = await searchParams;
  const folder: Folder = (FOLDERS as readonly string[]).includes(sp.folder ?? "") ? (sp.folder as Folder) : "inbox";
  const [rows, unread] = await Promise.all([listMail(ctx, folder, sp.q), unreadCount(ctx)]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="h1">Mail</h1><Link href="/mail/new" className="btn" data-testid="compose">Write</Link></div>
      <nav className="flex flex-wrap gap-2" aria-label="Folders">{FOLDERS.map((f) => <Link key={f} href={`/mail?folder=${f}`} aria-current={f === folder ? "page" : undefined} className={f === folder ? "btn" : "btn-secondary"}>{FOLDER_LABEL[f]}{f === "inbox" && unread ? ` (${unread})` : ""}</Link>)}</nav>
      <form className="flex gap-2"><input type="hidden" name="folder" value={folder} /><input name="q" defaultValue={sp.q ?? ""} placeholder="Search this folder" className="input max-w-sm" aria-label="Search" /><button className="btn-secondary">Search</button></form>
      {rows.length ? <ul className="card divide-y divide-stone-200 p-0 dark:divide-stone-800" data-testid="mail-list">{rows.map((m) => (
        <li key={m.id}><Link href={`/mail/${m.id}`} className="flex flex-wrap items-baseline gap-x-3 px-4 py-3 hover:bg-stone-50 dark:hover:bg-stone-900">
          <span className={`w-40 truncate ${m.unread ? "font-semibold" : ""}`}>{m.mine ? `To: ${m.to.join(", ") || "(nobody yet)"}` : m.from}</span>
          <span className={`min-w-0 flex-1 truncate ${m.unread ? "font-semibold" : ""}`}>{m.subject || "(no subject)"} <span className="muted font-normal">· {m.snippet}</span></span>
          <span className="muted text-xs">{when(m.at)}</span>
        </Link></li>))}</ul> : <p className="muted">Nothing in {FOLDER_LABEL[folder].toLowerCase()}{sp.q ? " matches your search" : ""}.</p>}
      <p className="muted text-xs">Mail stays inside EDUCOM. You can write to the people your role lets you reach, the same as chat. Rude words are hidden and threats are blocked.</p>
    </div>
  );
}
