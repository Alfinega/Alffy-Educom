import { redirect } from "next/navigation";
import { requireSession } from "@/lib/session";
import type { Role } from "@/lib/permissions";

const HOME: Record<Role, string> = {
  system_master: "/dashboard/master",
  system_admin: "/dashboard/master",
  system_operator: "/dashboard/master",
  institution_admin: "/dashboard/school",
  hod: "/dashboard/teaching",
  teacher: "/dashboard/teaching",
  student: "/dashboard/student",
  parent: "/dashboard/parent",
};

export default async function DashboardIndex() {
  const session = await requireSession();
  redirect(HOME[session.user.role as Role] ?? "/dashboard/settings");
}
