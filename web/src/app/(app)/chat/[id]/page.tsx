import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { membersOf, openMessage } from "@/lib/chat";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { sendMessage } from "../actions";
import { LiveRefresh } from "./live";
import { idParam } from "@/lib/ids";

export const metadata: Metadata = { title: "Chat" };
const when = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" });

export default async function Conversation({ params }: PageProps<"/chat/[id]">) {
  const ctx = await requirePage("chat.use", "safeguarding.manage");
  const id = idParam((await params).id);
  const c = await db.query.conversations.findFirst({ where: and(eq(s.conversations.id, id), eq(s.conversations.schoolId, ctx.school.id)) });
  if (!c) notFound();
  const mem = await membersOf([c.id]);
  const me = mem.find((m) => m.userId === ctx.user.id);
  const reviewing = !me && ctx.perms.has("safeguarding.manage") && c.involvesMinor;
  if (!me && !reviewing) notFound();
  // Saving pages for offline use (public/sw.js) must not count as reading: no audit entry, no read marker.
  const background = (await headers()).get("x-educom-prefetch") === "1";
  if (background && reviewing) notFound(); // a safeguarding review is never saved on a device
  if (background) { /* leave unread markers alone */ }
  else if (reviewing) await audit(ctx, "chat.safeguarding_view", "conversation", c.id);
  // Support sign-in can read chats (decision 18): log every chat opened, and leave the user's unread markers alone.
  else if (ctx.impersonation) await audit(ctx, "chat.support_view", "conversation", c.id);
  else await db.update(s.conversationMembers).set({ lastReadAt: new Date() }).where(and(eq(s.conversationMembers.conversationId, c.id), eq(s.conversationMembers.userId, ctx.user.id)));
  const msgs = await db.select().from(s.messages).where(and(eq(s.messages.conversationId, c.id), isNull(s.messages.hiddenAt))).orderBy(asc(s.messages.createdAt)).limit(300);
  const nm = (u: string) => mem.find((m) => m.userId === u)?.name ?? "Former member";
  const others = mem.filter((m) => m.userId !== ctx.user.id);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/chat" className="text-sm text-stone-500">← Chats</Link>
      <h1 className="h1">{c.title ?? others.map((m) => m.name).join(", ")}</h1>
      {reviewing && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">You are reviewing this chat as safeguarding lead. This view is logged.</p>}
      <div className="card space-y-3" data-testid="messages">
        {msgs.map((m) => {
          const mine = m.senderId === ctx.user.id;
          return (
            <div key={m.id} className={`flex ${mine ? "justify-end" : ""}`}>
              <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${mine ? "bg-brand-600 text-white" : "bg-stone-100"}`}>
                {!mine && <p className="text-xs font-semibold">{nm(m.senderId)}</p>}
                <p className="whitespace-pre-wrap">{openMessage(m.body)}</p>
                <p className={`text-[10px] ${mine ? "text-brand-100" : "text-stone-500"}`}>{when(m.createdAt)}</p>
              </div>
            </div>
          );
        })}
        {!msgs.length && <p className="muted text-sm">No messages yet. Say hello.</p>}
      </div>
      {me && (
        <ActionForm action={sendMessage} resetOnSuccess className="flex items-end gap-2">
          <input type="hidden" name="conversationId" value={c.id} />
          <div className="flex-1"><label htmlFor="body" className="sr-only">Message</label><textarea id="body" name="body" className="input min-h-12" placeholder="Write a message" required /><FormFieldError name="body" /></div>
          <Submit>Send</Submit>
        </ActionForm>
      )}
      <LiveRefresh />
    </div>
  );
}
