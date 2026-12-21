import "server-only";
import type { Ctx } from "./auth";

/** Admins edit every subject's topics; a head of department edits the subjects of their own department. */
export function canEditSubjects(ctx: Ctx): (department: string) => boolean {
  if (ctx.perms.has("settings.manage")) return () => true;
  const mine = new Set(ctx.memberships.filter((m) => m.role === "hod" && m.department).map((m) => m.department!));
  return (department) => mine.has(department);
}
