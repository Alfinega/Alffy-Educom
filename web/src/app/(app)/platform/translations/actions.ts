"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt } from "@/lib/action";
import { requireCtx } from "@/lib/auth";
import type { FormState } from "@/components/action-form";
import { saveOverrides } from "@/lib/i18n";
import { KEYS } from "@/lib/i18n-dict";

/** EDUCOM staff correct one language's words (C-EDU-087). Each field is named k<index into KEYS>. */
export async function saveTranslations(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const lang = z.enum(["sw", "fr", "lg", "ar"], "Pick a language").parse(fd.get("lang"));
    const rows: Record<string, string> = {};
    KEYS.forEach((k, i) => { const v = fd.get(`k${i}`); if (typeof v === "string") rows[k] = v; });
    await saveOverrides(ctx, { [lang]: rows });
    revalidatePath("/platform/translations");
    return "Saved. Everyone sees the corrected words from their next page.";
  });
}
