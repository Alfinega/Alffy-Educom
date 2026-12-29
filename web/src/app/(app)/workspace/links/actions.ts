"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt } from "@/lib/action";
import { requireCtx } from "@/lib/auth";
import type { FormState } from "@/components/action-form";
import { getT } from "@/lib/i18n";
import { noteText } from "@/lib/office/notes";
import { googleKeys } from "@/lib/office/links-api";
import { PROVIDERS, PROVIDER_NAME, googleAppId } from "@/lib/office/links-rules";
import { importLinked, pickerToken, saveLinked, setLinkSettings, unlink, type Source } from "@/lib/office/links";

const provider = z.enum(PROVIDERS, "Choose from the list");

export async function unlinkAccount(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const p = provider.parse(fd.get("provider"));
    await unlink(ctx, p);
    revalidatePath("/workspace", "layout");
    return `${PROVIDER_NAME[p]} is no longer linked. EDUCOM's keys to it are deleted.`;
  });
}

export async function saveLinkSettings(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const on = (n: string) => fd.get(n) === "on";
    await setLinkSettings(ctx, { google: { staff: on("google_staff"), students: on("google_students") }, github: { staff: on("github_staff"), students: on("github_students") } });
    revalidatePath("/workspace", "layout");
    return "Saved.";
  });
}

/** What Google's file picker needs in the browser. The key works for an hour at most, and only for files the person picks. */
export async function pickerKeys(): Promise<{ token?: string; key?: string; appId?: string; error?: string }> {
  let out: { token: string; key: string; appId: string } | undefined;
  const r = await attempt(async () => { const ctx = await requireCtx(); const k = googleKeys(); out = { token: await pickerToken(ctx), key: k.picker, appId: googleAppId(k.id) }; });
  return out ?? { error: r?.error };
}

const Src = z.discriminatedUnion("provider", [
  z.object({ provider: z.literal("google"), id: z.string().max(120) }),
  z.object({ provider: z.literal("github"), repo: z.string().max(200), path: z.string().max(800) }),
]);
/** Opens a file from Drive or GitHub as a new Office file. */
export async function openLinked(src: Source, sheet?: string): Promise<{ id?: string; notes?: string[]; sheets?: string[]; sheet?: string; error?: string }> {
  let got: Awaited<ReturnType<typeof importLinked>> | undefined;
  const r = await attempt(async () => { const ctx = await requireCtx(); got = await importLinked(ctx, Src.parse(src), z.string().max(100).optional().parse(sheet)); revalidatePath("/workspace", "layout"); });
  if (!got) return { error: r?.error };
  const { t } = await getT();
  return { id: got.file.id, notes: got.notes.map((n) => noteText(n, t)).filter(Boolean), sheets: got.sheets, sheet: got.sheet ?? undefined };
}

export async function saveOut(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const v = z.object({ fileId: z.uuid("Choose from the list"), provider, format: z.string().max(5), repo: z.string().max(200).optional(), folder: z.string().max(800).optional(), asNew: z.string().optional() }).parse(Object.fromEntries(fd));
    const r = await saveLinked(ctx, { ...v, asNew: v.asNew === "on" });
    revalidatePath(`/workspace/${v.fileId}`);
    revalidatePath("/workspace/links", "layout");
    return r.updated ? `Updated ${r.name} in ${PROVIDER_NAME[v.provider]}.` : `Saved ${r.name} to ${PROVIDER_NAME[v.provider]}.`;
  });
}
