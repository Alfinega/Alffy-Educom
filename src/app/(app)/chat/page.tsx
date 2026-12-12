import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, inArray, isNull, max } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { chatGraph, membersOf, myConversations } from "@/lib/chat";
import { streamsOf, streamLabel } from "@/lib/queries";
import { ROLE_LABEL } from "@/lib/rbac";
import { ActionForm, Submit } from "@/components/action-form";
import { createClassGroup, startChat } from "./actions";

export const metadata: Metadata = { title: "Chat" };
const when = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });

export default async function Chat() {
  const ctx = await requirePage("chat.use", "safeguarding.manage");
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
  const watch = ctx.perms.has("safeguarding.manage")
    ? await db.select().from(s.conversations).where(and(eq(s.conversations.schoolId, ctx.school.id), eq(s.conversations.involvesMinor, true))).orderBy(desc(s.conversations.createdAt)).limit(50) : [];
  const watchMem = await membersOf(watch.map((c) => c.id));

  return (
    <div className="space-y-6">
      <div><h1 className="h1">Chat</h1><p className="muted">Messages are encrypted when stored and checked by the content filter. They are not end-to-end encrypted: chats with a student can be reviewed by the school&apos;s safeguarding lead.</p></div>
      {g && (
        <div className="grid gap-4 sm:grid-cols-2">
          <ActionForm action={startChat} className="card flex items-end gap-2">
            <div className="flex-1"><label className="label" htmlFor="userId">New chat with</label>
              <select id="userId" name="userId" className="input" required><option value="">Choose…</option>{contacts.map((p) => <option key={p.userId} value={p.userId}>{p.name} ({ROLE_LABEL[p.role]})</option>)}</select></div>
            <Submit>Open</Submit>
          </ActionForm>
          {groupStreams.length > 0 && (
            <ActionForm action={createClassGroup} className="card flex items-end gap-2">
              <div className="flex-1"><label className="label" htmlFor="streamId">Class group for</label>
                <select id="streamId" name="streamId" className="input" required>{groupStreams.map((x) => <option key={x.id} value={x.id}>{streamLabel(x)}</option>)}</select></div>
              <Submit className="btn-secondary">Open group</Submit>
            </ActionForm>
          )}
        </div>
      )}
      <div className="card divide-y p-0">
        {list.map(({ c, name, unread, at }) => (
          <Link key={c.id} href={`/chat/${c.id}`} className="flex items-center justify-between gap-2 p-3 hover:bg-stone-50">
            <span className={unread ? "font-semibold" : ""}>{name || "Just you"}{c.kind === "class" && <span className="badge ml-2">group</span>}</span>
            <span className="muted text-xs">{unread && <span className="badge mr-2 bg-brand-100 text-brand-800">new</span>}{when(at)}</span>
          </Link>
        ))}
        {!list.length && <p className="muted p-3">No chats yet.</p>}
      </div>
      {watch.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">Safeguarding: chats involving students</h2>
          <p className="muted text-sm">Opening one is logged.</p>
          <div className="card divide-y p-0">{watch.map((c) => <Link key={c.id} href={`/chat/${c.id}`} className="block p-3 text-sm hover:bg-stone-50">{c.title ?? watchMem.filter((x) => x.conversationId === c.id).map((x) => x.name).join(" ↔ ")}</Link>)}</div>
        </section>
      )}
    </div>
  );
}
