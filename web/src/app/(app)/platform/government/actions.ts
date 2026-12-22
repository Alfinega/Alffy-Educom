"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt } from "@/lib/action";
import { Forbidden, refuseInSupportSession, requireCtx } from "@/lib/auth";
import { isSystemStaff } from "@/lib/chain-rules";
import { GOV_FIELDS, type GovField } from "@/lib/integrations-rules";
import { decideGovRequest, logGovRequest } from "@/lib/integrations";
import type { FormState } from "@/components/action-form";
import { flag, many, optionalId, readField, text } from "@/lib/form";

async function staff() {
  const ctx = await requireCtx();
  refuseInSupportSession(ctx);
  if (!isSystemStaff(ctx.user.systemRole)) throw new Forbidden("Only EDUCOM System Admins and Masters can do this.");
  return ctx;
}
const line = (min: number, max: number, msg: string) => z.string().trim().min(min, msg).max(max);

export async function logRequest(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staff();
    const tellSchool = !readField(fd, "gag", flag);
    await logGovRequest(ctx, {
      agency: readField(fd, "agency", line(2, 120, "Name the agency")),
      officer: readField(fd, "officer", line(2, 120, "Name the officer")),
      officerEmail: readField(fd, "officerEmail", z.email("Enter the officer's email")),
      reference: readField(fd, "reference", line(2, 80, "Enter their reference")),
      legalBasis: readField(fd, "legalBasis", line(1, 1000, "Write the legal basis")),
      kind: readField(fd, "kind", z.enum(["statistics", "records"])),
      schoolId: readField(fd, "schoolId", optionalId) ?? null,
      fields: readField(fd, "fields", many(z.enum(Object.keys(GOV_FIELDS) as [GovField, ...GovField[]]), 10)),
      tellSchool,
      gagReason: tellSchool ? null : readField(fd, "gagReason", text(500)).trim(),
    });
    revalidatePath("/platform/government");
    return "Logged. Another EDUCOM staff member has to approve or refuse it.";
  });
}

export async function decideRequest(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await staff();
    const approve = readField(fd, "approve", flag);
    const r = await decideGovRequest(ctx, readField(fd, "id", z.uuid()), approve, readField(fd, "note", line(10, 1000, "Write why, in at least 10 characters")));
    revalidatePath("/platform/government");
    return approve ? `Approved.${r.schoolId && r.tellSchool ? " The school's admins were told." : ""} The file can be downloaded for 7 days.` : "Refused.";
  });
}
