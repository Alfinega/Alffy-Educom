import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { membersOf } from "@/lib/chat";
import { ActionForm, FormFieldError, Submit } from "@/components/action-form";
import { sendMessage } from "../actions";
import { SecureChat } from "./secure-chat";
import { idParam } from "@/lib/ids";

export const metadata: Metadata = { title: "Chat" };

/**
 * A conversation. Messages are read and sent in the browser (encrypted chat, D-EDU-029). Someone outside the chat
 * reads it only with ?access= an approved safeguarding request, or inside an approved support sign-in.
 */
export default async function Conversation({ params, searchParams }: PageProps<"/chat/[id]">) {
  const ctx = await requirePage("chat.use", "safeguarding.manage");
  const id = idParam((await params).id);
  const sp = await searchParams;
  const access = typeof sp.access === "string" ? idParam(sp.access) : null;
  const c = await db.query.conversations.findFirst({ where: and(eq(s.conversations.id, id), eq(s.conversations.schoolId, ctx.school.id)) });
  if (!c) notFound();
  const mem = await membersOf([c.id]);
  const me = mem.find((m) => m.userId === ctx.user.id);
  if (!me && !access && !ctx.impersonation) notFound();
  const others = mem.filter((m) => m.userId !== ctx.user.id);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={access ? "/safeguarding" : "/chat"} className="text-sm text-stone-500">← {access ? "Safeguarding" : "Chats"}</Link>
      <h1 className="h1">{c.title ?? (me ? others : mem).map((m) => m.name).join(", ")}</h1>
      <SecureChat conversationId={c.id} requestId={access} legacySend={
        <ActionForm action={sendMessage} resetOnSuccess className="flex items-end gap-2">
          <input type="hidden" name="conversationId" value={c.id} />
          <div className="flex-1"><label htmlFor="legacy-body" className="sr-only">Message</label><textarea id="legacy-body" name="body" className="input min-h-12" placeholder="Write a message" required /><FormFieldError name="body" /></div>
          <Submit>Send</Submit>
        </ActionForm>
      } />
    </div>
  );
}
