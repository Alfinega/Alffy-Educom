"use server";
import { headers } from "next/headers";
import { attempt } from "@/lib/action";
import { handleInquiry } from "@/lib/inquiries";
import type { FormState } from "@/components/action-form";

export async function sendInquiry(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    return handleInquiry(Object.fromEntries(fd), ip);
  });
}
