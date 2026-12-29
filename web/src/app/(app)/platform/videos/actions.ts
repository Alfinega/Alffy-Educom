"use server";
import { revalidatePath } from "next/cache";
import { attempt } from "@/lib/action";
import { requireWrite } from "@/lib/auth";
import { flag, formId, optionalId, readForm, text } from "@/lib/form";
import { deleteLibraryVideo, saveLibraryVideo } from "@/lib/video-library";
import type { FormState } from "@/components/action-form";

export async function saveLibraryVideoAction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const { id, ...v } = readForm(fd, { id: optionalId, title: text(400), description: text(8000), url: text(2000), subject: text(200), levels: text(300), topic: text(300), credit: text(400), rights: text(2000), published: flag });
    await saveLibraryVideo(await requireWrite(), id ?? null, v);
    revalidatePath("/platform/videos");
    return id ? "Saved." : v.published ? "Added. Teachers can see it now." : "Added. Teachers will see it once you publish it.";
  });
}
export async function deleteLibraryVideoAction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    await deleteLibraryVideo(await requireWrite(), readForm(fd, { id: formId }).id);
    revalidatePath("/platform/videos");
    return "Deleted.";
  });
}
