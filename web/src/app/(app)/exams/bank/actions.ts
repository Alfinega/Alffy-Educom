"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePerm } from "@/lib/auth";
import { attempt } from "@/lib/action";
import { assertFeature } from "@/lib/safety";
import { many, readField, text } from "@/lib/form";
import { addToBank, removeFromBank, saveExamQuestionToBank, useInExam } from "@/lib/question-bank";
import type { FormState } from "@/components/action-form";

async function teacher() {
  const ctx = await requirePerm("learning.teach");
  await assertFeature(ctx.school.id, "exams");
  return ctx;
}
const optUuid = z.union([z.uuid(), z.literal("")]).optional().transform((v) => v || null);

export async function addBankQuestion(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await teacher();
    const v = z.object({
      subjectId: z.uuid("Choose a subject"), levelId: optUuid, topic: z.string().max(120).optional(),
      kind: z.enum(["mcq", "short"]), prompt: z.string().max(4000), options: z.string().max(4000).optional(), answer: z.string().max(2000).optional(),
      marks: z.coerce.number().int().min(1, "Marks are 1 to 50").max(50, "Marks are 1 to 50"),
    }).parse(Object.fromEntries(fd));
    await addToBank(ctx, { ...v, options: (v.options ?? "").split("\n"), answer: v.answer ?? null });
    revalidatePath("/exams/bank");
    return "Added to the question bank.";
  });
}

export async function removeBankQuestion(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await teacher();
    await removeFromBank(ctx, z.uuid().parse(fd.get("itemId")));
    revalidatePath("/exams/bank");
    return "Removed from the bank.";
  });
}

export async function saveToBank(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await teacher();
    await saveExamQuestionToBank(ctx, z.uuid().parse(fd.get("questionId")), readField(fd, "topic", text(120)) || null);
    revalidatePath("/exams/bank");
    return "Saved to the question bank.";
  });
}

export async function addFromBank(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await teacher();
    const examId = z.uuid().parse(fd.get("examId"));
    const r = await useInExam(ctx, examId, readField(fd, "itemId", many(z.uuid(), 100)));
    revalidatePath(`/exams/${examId}`);
    return `Added ${r.added} question${r.added === 1 ? "" : "s"}${r.skipped ? `; ${r.skipped} already in the exam` : ""}.`;
  });
}
