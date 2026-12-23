"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt } from "@/lib/action";
import { requirePerm } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { decideAppeal, dismissReports, setHidden, type ModKind } from "@/lib/moderation-queue";
import type { FormState } from "@/components/action-form";
import { flag, many, readField, text } from "@/lib/form";

const done = () => { revalidatePath("/moderation"); revalidatePath("/feed"); revalidatePath("/market"); };
const target = z.string().regex(/^(post|comment|listing):[0-9a-f-]{36}$/, "Pick items from the list.");

/** Hide, restore or dismiss the reports on several items at once (C-EDU-056). */
export async function bulkModerate(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("feed.manage", "market.manage");
    const op = z.enum(["hide", "restore", "dismiss"]).parse(fd.get("op"));
    const items = readField(fd, "item", many(target, 100));
    if (!items.length) throw new UserError("Tick at least one item first.");
    const reason = readField(fd, "reason", text(300)).trim() || "Hidden by the school after reports";
    let n = 0;
    for (const it of items) {
      const [kind, id] = it.split(":") as [ModKind, string];
      if (op === "dismiss") { await dismissReports(ctx, kind, id); n++; }
      else { await setHidden(ctx, kind, id, op === "hide", op === "hide" ? reason : null); n++; }
    }
    done();
    if (n === 1) return op === "hide" ? "Hid 1 item." : op === "restore" ? "Restored 1 item." : "Dismissed the reports on 1 item.";
    return op === "hide" ? `Hid ${n} items.` : op === "restore" ? `Restored ${n} items.` : `Dismissed the reports on ${n} items.`;
  });
}

export async function decide(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("feed.manage", "market.manage");
    const id = z.uuid().parse(fd.get("appealId"));
    const restore = readField(fd, "restore", flag);
    const note = readField(fd, "note", text(500)).trim() || null;
    if (!restore && !note) throw new UserError("Say why it stays hidden, so the author understands.");
    await decideAppeal(ctx, id, restore, note);
    done();
    return restore ? "Restored. The author has been told." : "Kept hidden. The author has been told.";
  });
}
