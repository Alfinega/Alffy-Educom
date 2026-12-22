"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt } from "@/lib/action";
import { requireCtx } from "@/lib/auth";
import type { FormState } from "@/components/action-form";
import { createFile, restoreVersion, saveFile, shareFile, trashFile, unshareFile } from "@/lib/workspace";

const uuid = z.uuid("Choose from the list");

export async function newFile(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const v = z.object({ kind: z.enum(["doc", "sheet", "slides", "code", "design"], "Pick a kind of file"), title: z.string().max(200) }).parse(Object.fromEntries(fd));
    const f = await createFile(ctx, v.kind, v.title);
    revalidatePath("/workspace");
    redirect(`/workspace/${f.id}`);
  });
}

/** Called by the editors. Returns the new version number so the next save is based on it. */
export async function saveWorkspace(id: string, title: string, content: unknown, baseVersion: number): Promise<{ ok?: string; error?: string; version?: number }> {
  let version: number | undefined;
  const r = await attempt(async () => {
    const ctx = await requireCtx();
    const row = await saveFile(ctx, uuid.parse(id), { title, content, baseVersion: z.number().int().parse(baseVersion) });
    version = row.version;
    revalidatePath(`/workspace/${id}`);
    return "Saved.";
  });
  return { ...(r ?? {}), version };
}

export async function shareWorkspace(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const v = z.object({ id: uuid, who: z.string().regex(/^(u|s):[0-9a-f-]{36}$/, "Choose a person or a class"), role: z.enum(["view", "edit"]) }).parse(Object.fromEntries(fd));
    const [t, target] = v.who.split(":");
    await shareFile(ctx, v.id, { userId: t === "u" ? target : null, streamId: t === "s" ? target : null, role: v.role });
    revalidatePath(`/workspace/${v.id}`);
    return v.role === "edit" ? "Shared: they can edit." : "Shared: they can read.";
  });
}

export async function unshareWorkspace(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const v = z.object({ id: uuid, shareId: uuid }).parse(Object.fromEntries(fd));
    await unshareFile(ctx, v.id, v.shareId);
    revalidatePath(`/workspace/${v.id}`);
    return "No longer shared.";
  });
}

export async function restoreWorkspaceVersion(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const v = z.object({ id: uuid, versionId: uuid }).parse(Object.fromEntries(fd));
    const row = await restoreVersion(ctx, v.id, v.versionId);
    revalidatePath(`/workspace/${v.id}`);
    return `Put back as version ${row.version}.`;
  });
}

export async function binWorkspace(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const v = z.object({ id: uuid, trashed: z.enum(["1", "0"]) }).parse(Object.fromEntries(fd));
    await trashFile(ctx, v.id, v.trashed === "1");
    revalidatePath("/workspace");
    revalidatePath(`/workspace/${v.id}`);
    return v.trashed === "1" ? "Moved to the bin. People it was shared with can't open it now." : "Restored.";
  });
}
