"use server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt } from "@/lib/action";
import { underLimit } from "@/lib/email-sign-in";
import { UserError } from "@/lib/errors";
import { readForm, text } from "@/lib/form";
import { clientIp } from "@/lib/login-defence-rules";
import { deviceName } from "@/lib/notifications";
import { readCode, SCREEN_COOKIE } from "@/lib/screen-rules";
import { closeScreen, openScreen } from "@/lib/shared-screens";
import type { FormState } from "@/components/action-form";

/** Only /screen ever receives this cookie, so a shared screen's code is no use on any other page (C-EDU-123). */
const jar = { httpOnly: true, sameSite: "strict" as const, path: "/screen", secure: !process.env.BETTER_AUTH_URL?.startsWith("http://") };

export async function openWithCode(_: FormState, fd: FormData): Promise<FormState> {
  let opened = false;
  const r = await attempt(async () => {
    const h = await headers(), ip = clientIp(h.get("x-forwarded-for")) ?? clientIp(h.get("x-real-ip")) ?? "unknown";
    if (!(await underLimit(`screen:${ip}`, 20, 15 * 60))) throw new UserError("Too many codes tried from this network. Wait 15 minutes and try again.");
    const code = readCode(readForm(fd, { code: text(40).pipe(z.string()) }).code);
    const x = code ? await openScreen(code, deviceName(h.get("user-agent"))) : { error: "That code doesn't work. Check it, or ask the school for a new one." };
    if ("error" in x) throw new UserError(x.error);
    (await cookies()).set(SCREEN_COOKIE, x.token, { ...jar, maxAge: 400 * 86_400 });
    opened = true;
    return "Opening…";
  });
  if (opened) redirect("/screen");
  return r;
}

export async function stopShowing() {
  const c = await cookies();
  await closeScreen(c.get(SCREEN_COOKIE)?.value);
  c.set(SCREEN_COOKIE, "", { ...jar, maxAge: 0 });
  redirect("/screen");
}
