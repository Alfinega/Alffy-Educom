import Link from "next/link";
import { requireCtx } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/rbac";
import type { Perm } from "@/lib/rbac";
import { logout, switchSchool } from "../login/actions";
import { NavLink } from "@/components/nav-link";

const NAV: { href: string; label: string; perms: Perm[] }[] = [
  { href: "/dashboard", label: "Dashboard", perms: ["students.view", "fees.view", "audit.view", "settings.manage"] },
  { href: "/admissions", label: "Admissions", perms: ["admissions.manage"] },
  { href: "/students", label: "Students", perms: ["students.view"] },
  { href: "/attendance", label: "Attendance", perms: ["attendance.mark"] },
  { href: "/timetable", label: "Timetable", perms: ["timetable.view", "timetable.manage"] },
  { href: "/grading", label: "Grading", perms: ["grades.enter"] },
  { href: "/reports", label: "Report cards", perms: ["students.view"] },
  { href: "/promotion", label: "Promotion", perms: ["promotion.run"] },
  { href: "/fees", label: "Fees", perms: ["fees.view", "fees.record"] },
  { href: "/portal", label: "Portal", perms: ["portal"] },
  { href: "/announcements", label: "Announcements", perms: ["announce.view", "announce.send"] },
  { href: "/campus", label: "Campus 3D", perms: ["students.view", "portal"] },
  { href: "/hr", label: "HR and leave", perms: ["hr.manage", "hr.self", "leave.approve"] },
  { href: "/payroll", label: "Payroll", perms: ["payroll.manage", "payroll.approve"] },
  { href: "/transport", label: "Transport", perms: ["transport.manage"] },
  { href: "/hostel", label: "Hostel", perms: ["hostel.manage"] },
  { href: "/library", label: "Library", perms: ["library.manage", "portal", "hr.self"] },
  { href: "/inventory", label: "Inventory", perms: ["inventory.manage"] },
  { href: "/alumni", label: "Alumni", perms: ["alumni.manage"] },
  { href: "/settings", label: "Settings", perms: ["settings.manage"] },
  { href: "/audit", label: "Audit log", perms: ["audit.view"] },
];

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const ctx = await requireCtx();
  const items = NAV.filter((n) => n.perms.some((p) => ctx.perms.has(p)));
  const roleText = ctx.user.systemRole
    ? ctx.user.systemRole.replace("_", " ")
    : ctx.memberships.map((m) => ROLE_LABEL[m.role] + (m.department ? ` · ${m.department}` : "")).join(", ");
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-stone-200 bg-white p-4 md:flex">
        <Link href="/" className="mb-6 flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 font-bold text-white">E</span>
          <span className="font-semibold">EDUCOM</span>
        </Link>
        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto">
          {items.map((i) => <NavLink key={i.href} href={i.href}>{i.label}</NavLink>)}
        </nav>
        <div className="border-t border-stone-200 pt-3 text-sm">
          <div className="font-medium">{ctx.user.name}</div>
          <div className="text-xs capitalize text-stone-500">{roleText}</div>
          <form action={logout}><button className="mt-2 text-xs text-stone-500 hover:text-ink">Sign out</button></form>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-stone-200 bg-white px-6 py-3">
          <div>
            <div className="text-sm font-semibold">{ctx.school.name}</div>
            <div className="text-xs text-stone-500">{ctx.school.country} · {ctx.school.currency}</div>
          </div>
          {ctx.allSchools.length > 1 && (
            <form action={switchSchool} className="flex items-center gap-2">
              <select name="schoolId" defaultValue={ctx.school.id} className="input w-auto py-1">
                {ctx.allSchools.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
              <button className="btn-secondary btn-sm">Switch</button>
            </form>
          )}
          <nav className="flex gap-3 overflow-x-auto text-sm md:hidden">
            {items.map((i) => <Link key={i.href} href={i.href}>{i.label}</Link>)}
          </nav>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
