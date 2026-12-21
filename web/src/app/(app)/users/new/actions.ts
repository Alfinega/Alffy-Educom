"use server";
import { revalidatePath } from "next/cache";
import { attempt } from "@/lib/action";
import { addStaffAccount, addStudent, addStudentLogin, addSystemAccount, requireAdder } from "@/lib/accounts";
import { addStaffAccountSchema, addSystemAccountSchema, quickStudentSchema, studentLoginSchema } from "@/lib/validation";
import type { FormState } from "@/components/action-form";

const done = () => { revalidatePath("/users"); revalidatePath("/users/new"); revalidatePath("/students"); };

export async function addStaffUser(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireAdder();
    const r = await addStaffAccount(ctx, addStaffAccountSchema.parse(Object.fromEntries(fd)));
    done();
    return r.message;
  });
}

export async function addSystemUser(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireAdder();
    const r = await addSystemAccount(ctx, addSystemAccountSchema.parse(Object.fromEntries(fd)));
    done();
    return r.message;
  });
}

export async function addStudentUser(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireAdder();
    const r = await addStudent(ctx, quickStudentSchema.parse(Object.fromEntries(fd)));
    done();
    return r.message;
  });
}

export async function addStudentSignIn(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requireAdder();
    const r = await addStudentLogin(ctx, studentLoginSchema.parse(Object.fromEntries(fd)));
    done();
    return r.message;
  });
}
