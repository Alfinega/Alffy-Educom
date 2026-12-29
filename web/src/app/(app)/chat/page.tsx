import type { Metadata } from "next";
import Link from "next/link";
import { and, inArray, isNull, max } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage, requireModule } from "@/lib/auth";
import { chatGraph, membersOf, myConversations } from "@/lib/chat";
import { streamsOf, streamLabel } from "@/lib/queries";
import { ROLE_LABEL } from "@/lib/rbac";
import { ActionForm, Submit } from "@/components/action-form";
import { createClassGroup, startChat } from "./actions";
import { CHAT_NO } from "@/lib/consent-rules";
import { chatRefused } from "@/lib/consents";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Chat") };
}
const when = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });

export default async function Chat() {
  const { t } = await getT();
  const ctx = await requirePage("chat.use", "safeguarding.manage");
  requireModule(ctx, "chat");
  const mine = await myConversations(ctx);
  const ids = mine.map((x) => x.c.id);
  const [mem, last] = await Promise.all([membersOf(ids),
    ids.length ? db.select({ id: s.messages.conversationId, at: max(s.messages.createdAt) }).from(s.messages).where(and(inArray(s.messages.conversationId, ids), isNull(s.messages.hiddenAt))).groupBy(s.messages.conversationId) : []]);
  const lastAt = (id: string) => last.find((l) => l.id === id)?.at ?? null;
  const list = mine.map(({ c, m }) => ({ c, unread: !!lastAt(c.id) && (!m.lastReadAt || lastAt(c.id)! > m.lastReadAt), at: lastAt(c.id) ?? c.createdAt,
    name: c.title ?? mem.filter((x) => x.conversationId === c.id && x.userId !== ctx.user.id).map((x) => x.name).join(", ") }))
    .sort((a, b) => b.at.getTime() - a.at.getTime());

  const g = ctx.perms.has("chat.use") ? await chatGraph(ctx.school.id) : null;
  const contacts = g ? [...g.people.values()].filter((p) => g.allowed(ctx.user.id, p.userId)).sort((a, b) => a.name.localeCompare(b.name)) : [];
  const groupStreams = g ? (ctx.roles.has("institution_admin") ? await streamsOf(ctx.school.id) : (await streamsOf(ctx.school.id)).filter((x) => g.staffStreams(ctx.user.id).has(x.id))) : [];
  const lead = ctx.perms.has("safeguarding.manage");
  const refused = (await chatRefused(ctx.school.id, [ctx.user.id])).size > 0;

  return (
    <div className="space-y-6">
      <div><h1 className="h1">{t("Chat")}</h1><p className="muted">{t("Encrypted chat: messages are locked on the sender's device and checked by the content filter there. They are not strictly end-to-end encrypted: the school's safeguarding lead can open a chat only with an open safeguarding case, a second approver and a time limit, and every message opened is logged.")}</p></div>
      {refused && <p className="card border-amber-300 text-sm">{t(CHAT_NO)}</p>}
      {g && !refused && (
        <div className="grid gap-4 sm:grid-cols-2">
          <ActionForm action={startChat} className="card flex items-end gap-2">
            <div className="flex-1"><label className="label" htmlFor="userId">{t("New chat with")}</label>
              <select id="userId" name="userId" className="input" required><option value="">{t("Choose…")}</option>{contacts.map((p) => <option key={p.userId} value={p.userId}>{p.name} ({ROLE_LABEL[p.role]})</option>)}</select></div>
            <Submit>{t("Open")}</Submit>
          </ActionForm>
          {groupStreams.length > 0 && (
            <ActionForm action={createClassGroup} className="card flex items-end gap-2">
              <div className="flex-1"><label className="label" htmlFor="streamId">{t("Class group for")}</label>
                <select id="streamId" name="streamId" className="input" required>{groupStreams.map((x) => <option key={x.id} value={x.id}>{streamLabel(x)}</option>)}</select></div>
              <Submit className="btn-secondary">{t("Open group")}</Submit>
            </ActionForm>
          )}
        </div>
      )}
      <div className="card divide-y p-0">
        {list.map(({ c, name, unread, at }) => (
          <Link key={c.id} href={`/chat/${c.id}`} className="flex items-center justify-between gap-2 p-3 hover:bg-stone-50">
            <span className={unread ? "font-semibold" : ""}>{name || t("Just you")}{c.kind === "class" && <span className="badge ml-2">group</span>}</span>
            <span className="muted text-xs">{unread && <span className="badge mr-2 bg-brand-100 text-brand-800">new</span>}{when(at)}</span>
          </Link>
        ))}
        {!list.length && <p className="muted p-3">{t("No chats yet.")}</p>}
      </div>
      {lead && <p className="muted text-sm">{t("To open a chat involving a student, ask from the student's case on")}{" "}<Link href="/safeguarding" className="underline">{t("Safeguarding")}</Link>{t(". A second lead has to approve it.")}</p>}
    </div>
  );
}
