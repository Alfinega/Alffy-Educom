"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt } from "@/lib/action";
import { requireCtx } from "@/lib/auth";
import type { FormState } from "@/components/action-form";
import { deleteDraft, markMail, moveMail, saveDraft, sendMail } from "@/lib/school-mail";

const uuid = z.uuid("Choose from the list");
const ids = z.array(uuid).max(200);
const Compose = z.object({
  to: ids, cc: ids, classes: z.array(z.object({ streamId: uuid, who: z.enum(["students", "parents"]) })).max(10).default([]),
  subject: z.string().max(400), body: z.string().max(40_000), replyToId: uuid.nullable().optional(), draftId: uuid.nullable().optional(),
});
type Out = { ok?: string; error?: string; id?: string };

/** Called by the compose screen. */
export async function sendMailAction(input: unknown): Promise<Out> {
  let id: string | undefined;
  const r = await attempt(async () => {
    const ctx = await requireCtx();
    const v = Compose.parse(input);
    id = await sendMail(ctx, v);
    revalidatePath("/mail");
    return "Sent.";
  });
  return { ...(r ?? {}), id };
}
export async function saveDraftAction(input: unknown): Promise<Out> {
  let id: string | undefined;
  const r = await attempt(async () => {
    const ctx = await requireCtx();
    const v = Compose.parse(input);
    id = await saveDraft(ctx, { id: v.draftId, to: v.to, cc: v.cc, subject: v.subject, body: v.body, replyToId: v.replyToId });
    revalidatePath("/mail");
    return "Draft saved.";
  });
  return { ...(r ?? {}), id };
}
export async function moveMailAction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const v = z.object({ id: uuid, folder: z.enum(["inbox", "archive", "trash", "sent", "gone"]) }).parse(Object.fromEntries(fd));
    await moveMail(ctx, v.id, v.folder);
    revalidatePath("/mail"); revalidatePath(`/mail/${v.id}`);
    return { inbox: "Moved to the inbox.", archive: "Archived.", trash: "Moved to the bin.", sent: "Moved back to Sent.", gone: "Deleted for you." }[v.folder];
  });
}
export async function markUnreadAction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    await markMail(ctx, uuid.parse(fd.get("id")), false);
    revalidatePath("/mail");
    return "Marked as unread.";
  });
}
export async function deleteDraftAction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    await deleteDraft(ctx, uuid.parse(fd.get("id")));
    revalidatePath("/mail");
    return "Draft deleted.";
  });
}
