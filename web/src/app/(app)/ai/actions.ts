"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt } from "@/lib/action";
import { requireCtx } from "@/lib/auth";
import type { FormState } from "@/components/action-form";
import { ask, deleteConversation, setAiPlatform, setSchoolAi } from "@/lib/ai";
import { AI_MODES, WRITING_TASKS } from "@/lib/ai-rules";

const Ask = z.object({
  conversationId: z.uuid().nullable().optional(), mode: z.enum(AI_MODES).optional(),
  text: z.string().max(10_000), task: z.enum(Object.keys(WRITING_TASKS) as [keyof typeof WRITING_TASKS]).nullable().optional(),
});

/** Called by the ask box. */
export async function askAction(input: unknown): Promise<{ conversationId?: string; answer?: string; error?: string }> {
  let out: { conversationId?: string; answer?: string } = {};
  const r = await attempt(async () => {
    const ctx = await requireCtx();
    const a = await ask(ctx, Ask.parse(input));
    out = { conversationId: a.conversationId, answer: a.answer };
    revalidatePath("/ai");
  });
  return r?.error ? { error: r.error } : out;
}

export async function deleteConversationAction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    await deleteConversation(ctx, z.uuid().parse(fd.get("id")));
    revalidatePath("/ai");
    redirect("/ai");
  });
}

export async function saveSchoolAiAction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    await setSchoolAi(ctx, { staff: fd.get("staff") === "on", students: fd.get("students") === "on", parents: fd.get("parents") === "on", dailyLimit: Number(fd.get("dailyLimit") ?? 30) });
    revalidatePath("/ai");
    return "Saved.";
  });
}

export async function savePlatformAiAction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    await setAiPlatform(ctx, { enabled: fd.get("enabled") === "on", model: String(fd.get("model") ?? "") });
    revalidatePath("/platform/ai");
    return "Saved.";
  });
}
