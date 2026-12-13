import Link from "next/link";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/rbac";
import type { Perm } from "@/lib/rbac";
import { logout, switchSchool } from "../login/actions";
import { cookies } from "next/headers";
import { NavLink } from "@/components/nav-link";
import { Shell } from "@/components/shell";
import { ThemePicker } from "@/components/theme-picker";
import { SupportBanner } from "@/components/support-banner";
import { ACCENT_COOKIE, MODE_COOKIE, SIDEBAR_COOKIE, parseAccent, parseMode } from "@/lib/theme";

const NAV: { href: string; label: string; perms: Perm[] }[] = [
  { href: "/dashboard", label: "Dashboard", perms: ["students.view", "fees.view", "audit.view", "settings.manage"] },
  { href: "/analytics", label: "Analytics", perms: ["analytics.view"] },
  { href: "/admissions", label: "Admissions", perms: ["admissions.manage"] },
  { href: "/students", label: "Students", perms: ["students.view"] },
  { href: "/attendance", label: "Attendance", perms: ["attendance.mark"] },
  { href: "/timetable", label: "Timetable", perms: ["timetable.view", "timetable.manage"] },
  { href: "/grading", label: "Grading", perms: ["grades.enter"] },
  { href: "/reports", label: "Report cards", perms: ["students.view"] },
  { href: "/promotion", label: "Promotion", perms: ["promotion.run"] },
  { href: "/assignments", label: "Assignments", perms: ["learning.teach", "learning.study"] },
  { href: "/exams", label: "Exams", perms: ["learning.teach", "learning.study"] },
  { href: "/fees", label: "Fees", perms: ["fees.view", "fees.record"] },
  { href: "/portal", label: "Portal", perms: ["portal"] },
  { href: "/announcements", label: "Announcements", perms: ["announce.view", "announce.send"] },
  { href: "/feed", label: "Community", perms: ["feed.use", "feed.manage"] },
  { href: "/voting", label: "Voting", perms: ["polls.vote", "polls.manage"] },
  { href: "/chat", label: "Chat", perms: ["chat.use", "safeguarding.manage"] },
  { href: "/market", label: "Marketplace", perms: ["market.use", "market.manage"] },
  { href: "/wallet", label: "Wallet", perms: ["wallet.use", "wallet.manage"] },
  { href: "/campus", label: "Campus 3D", perms: ["students.view", "portal"] },
  { href: "/hr", label: "HR and leave", perms: ["hr.manage", "hr.self", "leave.approve"] },
  { href: "/payroll", label: "Payroll", perms: ["payroll.manage", "payroll.approve"] },
  { href: "/transport", label: "Transport", perms: ["transport.manage"] },
  { href: "/hostel", label: "Hostel", perms: ["hostel.manage"] },
  { href: "/library", label: "Library", perms: ["library.manage", "portal", "hr.self"] },
  { href: "/inventory", label: "Inventory", perms: ["inventory.manage"] },
  { href: "/alumni", label: "Alumni", perms: ["alumni.manage"] },
  { href: "/safeguarding", label: "Safeguarding", perms: ["safeguarding.manage", "safeguarding.flag", "safeguarding.report"] },
  { href: "/users", label: "Users", perms: ["members.manage", "users.discipline"] },
  { href: "/roles", label: "Roles", perms: ["roles.manage"] },
  { href: "/switches", label: "Safety controls", perms: ["switches.manage", "settings.manage"] },
  { href: "/import", label: "Bulk import", perms: ["import.run"] },
  { href: "/settings", label: "Settings", perms: ["settings.manage"] },
  { href: "/api-keys", label: "Developer API", perms: ["settings.manage"] },
  { href: "/audit", label: "Audit log", perms: ["audit.view"] },
  { href: "/leads", label: "Demo requests", perms: ["switches.manage"] },
];

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const ctx = await requireCtx();
  // A temporary password or a role that requires two-step sign-in: finish that before anything else.
  if (!ctx.impersonation && (ctx.mustChangePassword || ctx.needsMfaSetup)) redirect("/account");
  const items = NAV.filter((n) => n.perms.some((p) => ctx.perms.has(p)) && (n.href !== "/leads" || ctx.user.systemRole === "system_master" || ctx.user.systemRole === "system_admin"));
  const roleText = ctx.user.systemRole
    ? ctx.user.systemRole.replace("_", " ")
    : ctx.memberships.map((m) => ROLE_LABEL[m.role] + (m.department ? ` · ${m.department}` : "")).join(", ");
  const jar = await cookies();
  const sidebar = (<>
    <Link href="/start" className="mb-6 flex items-center gap-2">
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 font-bold text-white">E</span>
      <span className="font-semibold">EDUCOM</span>
    </Link>
    <nav className="-mx-1 flex flex-1 flex-col gap-0.5 overflow-y-auto px-1">
      {items.map((i) => <NavLink key={i.href} href={i.href}>{i.label}</NavLink>)}
    </nav>
    <div className="space-y-3 border-t border-stone-200 pt-3 text-sm">
      <ThemePicker mode={parseMode(jar.get(MODE_COOKIE)?.value)} accent={parseAccent(jar.get(ACCENT_COOKIE)?.value)} />
      <div>
        <div className="font-medium">{ctx.user.name}</div>
        <div className="text-xs capitalize text-stone-500">{roleText}</div>
        <div className="mt-2 flex gap-3 text-xs text-stone-500"><Link href="/account" className="hover:text-ink">My account</Link><form action={logout}><button className="hover:text-ink">Sign out</button></form></div>
      </div>
    </div>
  </>);
  const top = (<>
    <div className="min-w-0">
      <div className="truncate text-sm font-semibold">{ctx.school.name}</div>
      <div className="truncate text-xs text-stone-500">{ctx.school.country} · {ctx.school.currency}</div>
    </div>
    {ctx.allSchools.length > 1 && (
      <form action={switchSchool} className="flex items-center gap-2">
        <select name="schoolId" defaultValue={ctx.school.id} aria-label="School" className="input w-auto max-w-40 py-1">
          {ctx.allSchools.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <button className="btn-secondary btn-sm">Switch</button>
      </form>
    )}
  </>);
  const banner = (ctx.readOnly || ctx.warnings.length > 0 || ctx.switchedOff.length > 0) ? (
    <div className="space-y-1 border-b border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 sm:px-6" role="status">
      {ctx.readOnly && <p><b>Read-only.</b> {ctx.readOnly}</p>}
      {ctx.warnings.map((w) => <p key={w}>{w}</p>)}
      {ctx.switchedOff.map((k) => <p key={k.feature}><b>{k.feature}</b> is switched off{k.platform ? " on EDUCOM" : ""}: {k.reason}</p>)}
    </div>
  ) : null;
  const support = ctx.impersonation && <SupportBanner imp={ctx.impersonation} userName={ctx.user.name} />;
  return <Shell sidebar={sidebar} top={top} banner={<>{support}{banner}</>} collapsed={jar.get(SIDEBAR_COOKIE)?.value === "hidden"}>{children}</Shell>;
}
