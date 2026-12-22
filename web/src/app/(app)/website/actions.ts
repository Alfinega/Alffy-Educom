"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt } from "@/lib/action";
import { requireCtx } from "@/lib/auth";
import type { FormState } from "@/components/action-form";
import { checkDomain, createPage, deletePage, markConnected, publishPage, removeDomain, savePage, setDomain } from "@/lib/site";

const uuid = z.uuid("Choose from the list");

export async function newPage(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const v = z.object({ slug: z.string().max(80), title: z.string().max(200) }).parse(Object.fromEntries(fd));
    const p = await createPage(ctx, v);
    revalidatePath("/website");
    redirect(`/website/${p.id}`);
  });
}

/** Called by the page editor. Returns the new version so the next save is based on it. */
export async function saveSitePage(id: string, v: { title: string; slug: string; blocks: unknown; inMenu: boolean }, baseVersion: number): Promise<{ ok?: string; error?: string; version?: number }> {
  let version: number | undefined;
  const r = await attempt(async () => {
    const ctx = await requireCtx();
    const row = await savePage(ctx, uuid.parse(id), { title: v.title, slug: v.slug, blocks: v.blocks, inMenu: !!v.inMenu, baseVersion: z.number().int().parse(baseVersion) });
    version = row.version;
    revalidatePath(`/website/${id}`);
    return "Saved.";
  });
  return { ...(r ?? {}), version };
}

export async function publishSitePage(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const v = z.object({ id: uuid, published: z.enum(["0", "1"]) }).parse(Object.fromEntries(fd));
    await publishPage(ctx, v.id, v.published === "1");
    revalidatePath("/website"); revalidatePath(`/website/${v.id}`);
    return v.published === "1" ? "Published: anyone can see this page." : "Taken off the website.";
  });
}

export async function deleteSitePage(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    await deletePage(ctx, uuid.parse(fd.get("id")));
    revalidatePath("/website");
    redirect("/website");
  });
}

export async function saveDomain(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    await setDomain(ctx, z.string().max(260).parse(fd.get("domain")));
    revalidatePath("/website");
    return "Domain saved. Add the records below at your domain company, then press Check.";
  });
}
export async function checkSiteDomain(): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const d = await checkDomain(ctx);
    revalidatePath("/website");
    return d?.lastResult ?? "Checked.";
  });
}
export async function removeSiteDomain(): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    await removeDomain(ctx);
    revalidatePath("/website");
    return "Domain removed.";
  });
}
export async function markDomainConnected(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const v = z.object({ id: uuid, connected: z.enum(["0", "1"]) }).parse(Object.fromEntries(fd));
    await markConnected(ctx, v.id, v.connected === "1");
    revalidatePath("/platform/domains");
    return v.connected === "1" ? "Marked as connected." : "Marked as not connected.";
  });
}
