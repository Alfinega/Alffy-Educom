"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt } from "@/lib/action";
import { requirePerm } from "@/lib/auth";
import { setBoard } from "@/lib/practice";
import type { FormState } from "@/components/action-form";

/** The school admin shows or hides the top ten (C-EDU-118). Starting a round is lab/actions.ts practise. */
export async function switchBoard(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const on = z.enum(["1", "0"]).parse(fd.get("on")) === "1";
    await setBoard(ctx, on);
    revalidatePath("/lab/practice");
    return on ? "Students can see the leaderboard." : "The leaderboard is hidden from students.";
  });
}
