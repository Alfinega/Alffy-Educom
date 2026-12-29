"use server";
import { revalidatePath } from "next/cache";
import { attempt } from "@/lib/action";
import { requirePerm } from "@/lib/auth";
import { recordLesson, removeLesson } from "@/lib/topic-progress";
import type { FormState } from "@/components/action-form";

/* Topic progress (C-EDU-117). The rules are in lib/topic-progress.ts, which the API uses too. */

const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").replace(/\r\n/g, "\n");
const refresh = (v: { streamId: string; subjectId: string }) => { revalidatePath("/topics"); revalidatePath(`/topics/${v.streamId}/${v.subjectId}`); };

export async function record(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("grades.enter");
    refresh(await recordLesson(ctx, { streamId: text(fd, "classId"), topicId: text(fd, "topicId"), taughtOn: text(fd, "taughtOn"), note: text(fd, "note"), finished: fd.get("finished") === "on" }));
    return "Lesson recorded.";
  });
}

export async function takeOff(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    refresh(await removeLesson(await requirePerm("grades.enter"), text(fd, "id")));
    return "Taken off.";
  });
}
