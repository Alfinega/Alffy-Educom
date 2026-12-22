"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt } from "@/lib/action";
import { requireCtx, requirePerm } from "@/lib/auth";
import type { FormState } from "@/components/action-form";
import { answerGame, createGame, joinGame, startPractice, stepGame } from "@/lib/games";
import { GAME_MAX_QUESTIONS, GAME_MAX_SECONDS, GAME_MIN_QUESTIONS, GAME_MIN_SECONDS } from "@/lib/game-rules";
import { closeActivity, createActivity, giveFeedback, submitResponse } from "@/lib/sim-activities";

const uuid = z.uuid("Choose from the list");

/** A teacher starts a live quiz from the question bank (C-EDU-081). "class|subject" or "|subject" for any class. */
export async function hostGame(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("learning.teach");
    const v = z.object({
      pick: z.string().regex(/^[0-9a-f-]{0,36}\|[0-9a-f-]{36}$/, "Choose a class and subject"),
      topic: z.string().trim().max(80).optional(),
      count: z.coerce.number().int("Whole numbers only").min(GAME_MIN_QUESTIONS, `At least ${GAME_MIN_QUESTIONS}`).max(GAME_MAX_QUESTIONS, `At most ${GAME_MAX_QUESTIONS}`),
      seconds: z.coerce.number().int("Whole numbers only").min(GAME_MIN_SECONDS, `At least ${GAME_MIN_SECONDS}`).max(GAME_MAX_SECONDS, `At most ${GAME_MAX_SECONDS}`),
      title: z.string().trim().max(80).optional(),
    }).parse(Object.fromEntries(fd));
    const [streamId, subjectId] = v.pick.split("|");
    const g = await createGame(ctx, { subjectId: uuid.parse(subjectId), streamId: streamId ? uuid.parse(streamId) : null, topic: v.topic || null, count: v.count, seconds: v.seconds, title: v.title || null });
    revalidatePath("/lab");
    redirect(`/lab/games/${g.id}`);
  });
}

export async function joinWithCode(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    const code = z.string().trim().regex(/^\d{6}$/, "Enter the six-digit code").parse(fd.get("code"));
    const g = await joinGame(ctx, code);
    redirect(`/lab/games/${g.id}`);
  });
}

export async function practise(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("learning.study");
    const g = await startPractice(ctx, uuid.parse(fd.get("subjectId")));
    redirect(`/lab/games/${g.id}`);
  });
}

/** Host buttons: start, reveal, next, end. Called from the live game screen. */
export async function moveGame(id: string, step: "start" | "reveal" | "next" | "end"): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireCtx();
    await stepGame(ctx, uuid.parse(id), z.enum(["start", "reveal", "next", "end"]).parse(step));
    revalidatePath("/lab");
    return "Done.";
  });
}

export async function sendAnswer(id: string, index: number, choice: number): Promise<FormState & { result?: Awaited<ReturnType<typeof answerGame>> }> {
  let result: Awaited<ReturnType<typeof answerGame>> | undefined;
  const r = await attempt(async () => {
    const ctx = await requireCtx();
    result = await answerGame(ctx, uuid.parse(id), z.number().int().min(0).parse(index), z.number().int().min(0).parse(choice));
    return result.correct ? "Right!" : "Not this time.";
  });
  return { ...r, result };
}

/* Simulation activities (C-EDU-082). */
const paramsField = z.string().max(2000).optional().transform((v, c) => {
  if (!v) return {};
  try { const o = JSON.parse(v); if (o && typeof o === "object" && !Array.isArray(o)) return o as Record<string, unknown>; } catch { /* fall through */ }
  c.addIssue({ code: "custom", message: "The simulation settings didn't come through. Try again." }); return z.NEVER;
});

export async function setSimActivity(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("learning.teach");
    const v = z.object({
      pick: z.string().regex(/^[0-9a-f-]{36}\|[0-9a-f-]{36}$/, "Choose a class and subject"),
      simKey: z.string().min(1, "Pick a simulation"),
      instructions: z.string().max(2000, "Keep it under 2,000 characters"),
      dueOn: z.string().optional().transform((x) => x || null).pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date").nullable()),
      params: paramsField,
    }).parse(Object.fromEntries(fd));
    const [streamId, subjectId] = v.pick.split("|");
    const a = await createActivity(ctx, { streamId, subjectId, simKey: v.simKey, params: v.params, instructions: v.instructions, dueOn: v.dueOn });
    revalidatePath("/lab");
    redirect(`/lab/sims/activity/${a.id}`);
  });
}

export async function answerSimActivity(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("learning.study");
    const v = z.object({ id: uuid, answer: z.string().max(5000), params: paramsField }).parse(Object.fromEntries(fd));
    await submitResponse(ctx, v.id, { answer: v.answer, params: v.params });
    revalidatePath(`/lab/sims/activity/${v.id}`);
    return "Answer saved. You can change it until the due date.";
  });
}

export async function replySimAnswer(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("learning.teach");
    const v = z.object({ id: uuid, studentId: uuid, feedback: z.string().max(1000) }).parse(Object.fromEntries(fd));
    await giveFeedback(ctx, v.id, v.studentId, v.feedback);
    revalidatePath(`/lab/sims/activity/${v.id}`);
    return "Reply saved.";
  });
}

export async function closeSimActivity(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("learning.teach");
    const v = z.object({ id: uuid, closed: z.enum(["1", "0"]) }).parse(Object.fromEntries(fd));
    await closeActivity(ctx, v.id, v.closed === "1");
    revalidatePath(`/lab/sims/activity/${v.id}`);
    return v.closed === "1" ? "Closed. Students can't change their answers now." : "Reopened.";
  });
}
