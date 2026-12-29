"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt } from "@/lib/action";
import { requirePerm } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { addEntries, createCompetition, removeEntries, setCompetitionClosed, updateCompetition, updateEntries, type EntryChange } from "@/lib/competitions";
import { MAX_STAGES, parseCategories } from "@/lib/competition-rules";
import type { FormState } from "@/components/action-form";

/* School competitions (C-EDU-113). The rules are in lib/competitions.ts, which the API uses too. */

const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").replace(/\r\n/g, "\n").trim();

export async function saveCompetition(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("learning.teach");
    const stages = [];
    for (let i = 0; i < MAX_STAGES; i++) {
      const x = { name: text(fd, `stage.${i}.name`), startsOn: text(fd, `stage.${i}.from`), endsOn: text(fd, `stage.${i}.to`) };
      if (x.name || x.startsOn || x.endsOn) stages.push({ ...x, endsOn: x.endsOn || x.startsOn });
    }
    const fee = text(fd, "fee").replace(/[,\s]/g, "");
    const v = { kind: text(fd, "kind"), name: text(fd, "name"), organiser: text(fd, "organiser"), details: text(fd, "details"), stages, categories: parseCategories(text(fd, "categories")), fee: fee ? Number(fee) : 0 };
    let id = text(fd, "id");
    if (id) await updateCompetition(ctx, id, v); else id = await createCompetition(ctx, v);
    revalidatePath("/competitions");
    redirect(`/competitions/${id}`);
  });
}

export async function closeCompetition(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("learning.teach");
    const v = z.object({ id: z.uuid(), closed: z.enum(["1", "0"]) }).parse(Object.fromEntries(fd));
    await setCompetitionClosed(ctx, v.id, v.closed === "1");
    revalidatePath(`/competitions/${v.id}`);
    return v.closed === "1" ? "Closed. No more learners can join." : "Open again.";
  });
}

export async function addToTeam(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("learning.teach");
    const id = z.uuid().parse(fd.get("id"));
    const r = await addEntries(ctx, id, z.array(z.uuid()).parse(fd.getAll("student")), text(fd, "category"));
    revalidatePath(`/competitions/${id}`);
    return r.added === 1 ? "1 learner added. Their family is told in the app." : `${r.added} learners added. Their families are told in the app.`;
  });
}

/** One change for every ticked learner. */
export async function changeTeam(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("learning.teach");
    const id = z.uuid().parse(fd.get("id")), entries = z.array(z.uuid()).parse(fd.getAll("entry")), what = text(fd, "what");
    if (what === "remove") {
      const n = await removeEntries(ctx, id, entries);
      revalidatePath(`/competitions/${id}`);
      return n === 1 ? "1 learner taken out." : `${n} learners taken out.`;
    }
    const [kind, value] = [what.split(":")[0], what.slice(what.indexOf(":") + 1)];
    const change: EntryChange | null = kind === "stage" ? { stage: Number(value) } : kind === "status" ? { status: z.enum(["in", "out", "withdrawn"]).parse(value) } : kind === "category" ? { category: value }
      : kind === "fee" ? { feeReceived: value === "1" } : kind === "result" ? { result: text(fd, "result") } : null;
    if (!change) throw new UserError("Choose what to change.");
    const n = await updateEntries(ctx, id, entries, change);
    revalidatePath(`/competitions/${id}`);
    return n === 1 ? "1 learner updated." : `${n} learners updated.`;
  });
}
