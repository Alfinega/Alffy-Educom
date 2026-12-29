"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt } from "@/lib/action";
import { requireCtx } from "@/lib/auth";
import type { FormState } from "@/components/action-form";
import { addVideo, deleteVideo, recordWatch, updateVideo } from "@/lib/video-lessons";

const uuid = z.uuid("Choose from the list");
const read = (fd: FormData) => z.object({
  libraryVideoId: z.union([uuid, z.literal("")]).transform((x) => x || null), title: z.string().max(400), description: z.string().max(8000).default(""), url: z.string().max(2000),
  subjectId: z.union([uuid, z.literal("")]).transform((x) => x || null), classIds: z.array(uuid).max(100), wholeSchool: z.boolean(), archived: z.boolean(),
}).parse({ libraryVideoId: fd.get("libraryVideoId") ?? "", title: fd.get("title") ?? "", description: fd.get("description") ?? "", url: fd.get("url") ?? "", subjectId: fd.get("subjectId") ?? "", classIds: fd.getAll("classIds"), wholeSchool: fd.get("wholeSchool") === "on", archived: fd.get("archived") === "on" });

export async function addVideoAction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const id = await addVideo(ctx, read(fd));
    revalidatePath("/videos");
    redirect(`/videos/${id}`);
  });
}
export async function updateVideoAction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const id = uuid.parse(fd.get("id"));
    await updateVideo(ctx, id, read(fd));
    revalidatePath(`/videos/${id}`);
    return "Saved.";
  });
}
export async function deleteVideoAction(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    await deleteVideo(ctx, uuid.parse(fd.get("id")));
    revalidatePath("/videos");
    redirect("/videos");
  });
}
/** Called by the player as the video plays. */
export async function watchAction(id: string, progress: number, done = false): Promise<{ progress?: number; state?: string; error?: string }> {
  try {
    const ctx = await requireCtx();
    return await recordWatch(ctx, uuid.parse(id), { progress: z.number().min(0).max(1000).parse(progress), done: !!done });
  } catch { return { error: "Couldn't save how far you watched." }; }
}
