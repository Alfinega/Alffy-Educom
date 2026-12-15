"use server";
import { headers } from "next/headers";
import { attempt } from "@/lib/action";
import { handleDemoRequest } from "@/lib/demo-requests";
import type { FormState } from "@/components/action-form";

export async function requestDemo(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    return handleDemoRequest(Object.fromEntries(fd), ip);
  });
}
