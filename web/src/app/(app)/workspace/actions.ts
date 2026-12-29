"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt } from "@/lib/action";
import { requireCtx } from "@/lib/auth";
import type { FormState } from "@/components/action-form";
import { getT } from "@/lib/i18n";
import { noteText, type Note } from "@/lib/office/notes";
import { FILE_KINDS } from "@/lib/workspace-rules";
import { createFile, restoreVersion, saveFile, shareFile, trashFile, unshareFile } from "@/lib/workspace";

const uuid = z.uuid("Choose from the list");

export async function newFile(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const v = z.object({ kind: z.enum(FILE_KINDS, "Pick a kind of file"), title: z.string().max(200) }).parse(Object.fromEntries(fd));
    const f = await createFile(ctx, v.kind, v.title);
    revalidatePath("/workspace", "layout");
    redirect(`/workspace/${f.id}`);
  });
}

const NoteIn = z.array(z.object({ code: z.string().max(40), n: z.array(z.union([z.number(), z.string().max(100)])).max(5) })).max(20);
/** Called after the browser has read a Word, Excel, PowerPoint or text file (C-EDU-130): saves what it read as a new file. The file itself never leaves the person's device. */
export async function openWorkspace(v: { kind: string; title: string; content: unknown; from: string; notes: Note[] }): Promise<{ id?: string; error?: string; notes?: string[] }> {
  let id: string | undefined;
  const r = await attempt(async () => {
    const ctx = await requireCtx();
    const f = await createFile(ctx, z.enum(["doc", "sheet", "slides"]).parse(v.kind), z.string().max(200).parse(v.title), v.content ?? null, z.string().regex(/^[a-z0-9]{1,8}$/).parse(v.from));
    id = f.id;
    revalidatePath("/workspace", "layout");
  });
  if (r?.error || !id) return { error: r?.error };
  const { t } = await getT();
  return { id, notes: NoteIn.catch([]).parse(v.notes).map((n) => noteText(n, t)).filter(Boolean) };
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
    revalidatePath("/workspace", "layout");
    revalidatePath(`/workspace/${v.id}`);
    return v.trashed === "1" ? "Moved to the bin. People it was shared with can't open it now." : "Restored.";
  });
}
