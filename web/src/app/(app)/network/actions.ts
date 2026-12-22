"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt } from "@/lib/action";
import { requirePerm } from "@/lib/auth";
import type { FormState } from "@/components/action-form";
import { flag, formId, readField, text } from "@/lib/form";
import { answerConnection, removeConnection, requestConnection, saveProfile } from "@/lib/network";

const done = () => revalidatePath("/network");
const years = z.preprocess((v) => (v === "" || v === undefined || v === null ? null : Number(v)), z.number().int("Years teaching must be a whole number.").min(0).max(60, "Years teaching must be 60 or less.").nullable());

export async function saveMyProfile(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("hr.self");
    const note = await saveProfile(ctx, {
      headline: readField(fd, "headline", text(120)), about: readField(fd, "about", text(1000)), skills: readField(fd, "skills", text(800)),
      yearsTeaching: readField(fd, "yearsTeaching", years), openToMentor: readField(fd, "openToMentor", flag), listed: readField(fd, "listed", flag),
    });
    done();
    return note;
  });
}

export async function requestConnect(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("hr.self");
    const r = await requestConnection(ctx, readField(fd, "userId", formId), readField(fd, "note", text(300)));
    done();
    return r.note;
  });
}

export async function answerRequest(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("hr.self");
    const note = await answerConnection(ctx, readField(fd, "connectionId", formId), readField(fd, "accept", flag));
    done();
    return note;
  });
}

export async function removeLink(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("hr.self");
    const note = await removeConnection(ctx, readField(fd, "connectionId", formId));
    done();
    return note;
  });
}
