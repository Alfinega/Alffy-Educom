"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt } from "@/lib/action";
import { requirePerm } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { createChallenge, setBoard, setChallengeLive, submitAnswer } from "@/lib/practice";
import { MAX_CASES, MAX_CODE, parseFunctionCase, type Case } from "@/lib/practice-rules";
import type { FormState } from "@/components/action-form";

/* Coding practice (C-EDU-112). The rules are in lib/practice.ts, which the API uses too. */

const outputs = z.array(z.object({ value: z.unknown().optional(), error: z.string().max(2000).optional() })).max(MAX_CASES);

/** Sends an answer: the code, and what it gave for each check in the student's browser. */
export async function sendCode(key: string, code: string, given: unknown): Promise<FormState & { verdict?: Awaited<ReturnType<typeof submitAnswer>> }> {
  let verdict: Awaited<ReturnType<typeof submitAnswer>> | undefined;
  const r = await attempt(async () => {
    const ctx = await requirePerm("learning.study", "learning.teach");
    verdict = await submitAnswer(ctx, z.string().max(80).parse(key), { code: z.string().max(MAX_CODE, "Keep your code under 20,000 characters.").parse(code), outputs: outputs.parse(given) });
    if (verdict.points) revalidatePath("/lab/practice");
    return "Checked.";
  });
  return { ...r, verdict };
}

export async function addChallenge(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("learning.teach");
    const v = z.object({
      title: z.string().trim(), language: z.string(), difficulty: z.string(), prompt: z.string(), functionName: z.string().trim().optional().default(""),
      starterCode: z.string().optional().default(""), explanation: z.string().optional().default(""),
    }).parse(Object.fromEntries([...fd].filter(([k]) => !k.startsWith("case."))));
    const cases: Case[] = [];
    for (let i = 0; i < MAX_CASES; i++) {
      const input = String(fd.get(`case.${i}.input`) ?? "").replace(/\r\n/g, "\n"), answer = String(fd.get(`case.${i}.answer`) ?? "").replace(/\r\n/g, "\n");
      if (!input.trim() && !answer.trim()) continue;
      const hidden = fd.has(`case.${i}.hidden`);
      if (v.functionName) {
        const c = parseFunctionCase(input, answer);
        if (!c) throw new UserError(`Check ${i + 1}: write the values as in code, such as 3, "Aisha" or [1, 2].`);
        cases.push({ ...c, ...(hidden && { hidden }) });
      } else cases.push({ args: [input], expected: answer, ...(hidden && { hidden }) });
    }
    const id = await createChallenge(ctx, { ...v, starterCode: v.starterCode.replace(/\r\n/g, "\n"), cases });
    revalidatePath("/lab/practice");
    redirect(`/lab/practice/${id}`);
  });
}

export async function showChallenge(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("learning.teach");
    const v = z.object({ key: z.uuid(), live: z.enum(["1", "0"]) }).parse(Object.fromEntries(fd));
    await setChallengeLive(ctx, v.key, v.live === "1");
    revalidatePath("/lab/practice");
    return v.live === "1" ? "Students can see it again." : "Hidden from students. Points already earned stay.";
  });
}

export async function switchBoard(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("settings.manage");
    const on = z.enum(["1", "0"]).parse(fd.get("on")) === "1";
    await setBoard(ctx, on);
    revalidatePath("/lab/practice");
    return on ? "Students can see the leaderboard." : "The leaderboard is hidden from students.";
  });
}
