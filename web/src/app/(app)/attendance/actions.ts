"use server";
import { revalidatePath } from "next/cache";
import { requirePerm } from "@/lib/auth";
import { recordAttendance } from "@/lib/attendance-service";
import { attempt } from "@/lib/action";
import { nest } from "@/lib/form";
import { attendanceSchema } from "@/lib/validation";
import type { FormState } from "@/components/action-form";

export async function saveAttendance(_: FormState, fd: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await requirePerm("attendance.mark");
    const raw = nest(fd) as { rows?: Record<string, unknown> } & Record<string, unknown>;
    const v = attendanceSchema.parse({ ...raw, rows: Object.values(raw.rows ?? {}) });
    const { count, alertNote } = await recordAttendance(ctx, v);
    revalidatePath("/attendance");
    return `Attendance saved for ${count} students.${alertNote}`;
  });
}
