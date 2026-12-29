"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt } from "@/lib/action";
import { requirePerm } from "@/lib/auth";
import { fromKampala } from "@/lib/events";
import { askHelp, closeHelp, replyHelp, setSession } from "@/lib/questions";
import type { FormState } from "@/components/action-form";

/* Questions and feedback (C-EDU-115). The rules are in lib/questions.ts, which the API uses too. */

const who = () => requirePerm("learning.study", "learning.teach", "portal", "hr.self", "settings.manage");
const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").replace(/\r\n/g, "\n");

export async function ask(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await who();
    const [toUserId, subjectId] = text(fd, "teacher").split("|");
    const id = await askHelp(ctx, { kind: text(fd, "kind"), title: text(fd, "title"), body: text(fd, "body"), toUserId, subjectId });
    revalidatePath("/questions");
    redirect(`/questions/${id}`);
  });
}

export async function reply(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await who(), id = z.uuid().parse(fd.get("id"));
    await replyHelp(ctx, id, text(fd, "body"));
    revalidatePath(`/questions/${id}`);
    return "Sent.";
  });
}

export async function planSession(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await who(), id = z.uuid().parse(fd.get("id"));
    await setSession(ctx, id, fromKampala(text(fd, "day"), text(fd, "time") || "00:00"), text(fd, "place"));
    revalidatePath(`/questions/${id}`);
    return "Time set. The student is told in the app.";
  });
}

export async function closeIt(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await who(), id = z.uuid().parse(fd.get("id"));
    await closeHelp(ctx, id);
    revalidatePath(`/questions/${id}`);
    return "Closed.";
  });
}
