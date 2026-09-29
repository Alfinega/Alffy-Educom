import Link from "next/link";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { DashIcon } from "@/components/dashboard";
import { SignOutButton } from "@/components/sign-out-button";
import type { Role } from "@/lib/permissions";

const NAV: { href: string; label: string; icon: string; roles: Role[] }[] = [
  {
    href: "/dashboard/master",
    label: "Platform",
    icon: "home",
    roles: ["system_master", "system_admin", "system_operator"],
  },
  {
    href: "/dashboard/school",
    label: "School",
    icon: "building",
    roles: ["system_master", "system_admin", "institution_admin"],
  },
  {
    href: "/dashboard/admissions",
    label: "Admissions",
    icon: "users",
    roles: ["system_master", "system_admin", "institution_admin", "hod"],
  },
  {
    href: "/dashboard/enrolments",
    label: "Enrolments",
    icon: "grad",
    roles: [
      "system_master",
      "system_admin",
      "institution_admin",
      "hod",
      "teacher",
      "student",
      "parent",
    ],
  },
  {
    href: "/dashboard/courses",
    label: "Courses",
    icon: "book",
    roles: [
      "system_master",
      "system_admin",
      "institution_admin",
      "hod",
      "teacher",
      "student",
      "parent",
    ],
  },
  {
    href: "/dashboard/teaching",
    label: "Teaching",
    icon: "bolt",
    roles: ["hod", "teacher"],
  },
  {
    href: "/dashboard/student",
    label: "Learning",
    icon: "grad",
    roles: ["student"],
  },
  {
    href: "/dashboard/parent",
    label: "Family",
    icon: "heart",
    roles: ["parent"],
  },
];

function initials(name: string) {
  return name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireSession();
  const role = session.user.role as Role;
  const links = NAV.filter((n) => n.roles.includes(role));
  const institutionId = (
    session.user as { institutionId?: string | null }
  ).institutionId;
  const institution = institutionId
    ? await db.institution.findUnique({ where: { id: institutionId } })
    : null;

  const nav = (
    <>
      {links.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className="flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-zinc-400 transition-colors hover:bg-white/5 hover:text-zinc-100"
        >
          <DashIcon name={l.icon} />
          {l.label}
        </Link>
      ))}
      <Link
        href="/dashboard/settings"
        className="flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-zinc-400 transition-colors hover:bg-white/5 hover:text-zinc-100"
      >
        <DashIcon name="gear" />
        Settings
      </Link>
    </>
  );

  return (
    <div className="min-h-full bg-[#0c0913] font-sans text-zinc-100">
      <div className="mx-auto flex min-h-screen max-w-7xl">
        {/* Sidebar */}
        <aside className="hidden w-60 shrink-0 flex-col border-r border-white/10 p-4 md:flex">
          <Link href="/" className="flex items-center gap-2 px-2 py-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500 text-sm font-bold text-white">
              A
            </span>
            <span className="text-sm font-semibold tracking-tight">
              Alffy Educom
            </span>
          </Link>
          <nav className="mt-4 flex-1 space-y-1">{nav}</nav>
          <div className="mt-4 border-t border-white/10 pt-4">
            <SignOutButton />
          </div>
        </aside>

        {/* Main column */}
        <div className="min-w-0 flex-1">
          {/* Topbar */}
          <header className="flex items-center justify-between gap-4 border-b border-white/10 px-6 py-3">
            <p className="hidden text-[11px] font-semibold tracking-widest text-zinc-500 uppercase sm:block">
              Alffy Educom · {role.replaceAll("_", " ")}
            </p>
            {/* Mobile nav */}
            <nav className="flex gap-1 overflow-x-auto md:hidden">{nav}</nav>
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-violet-500/20 text-xs font-bold text-violet-200 ring-1 ring-violet-500/40">
                {initials(session.user.name)}
              </span>
              <span className="hidden text-sm leading-tight sm:block">
                <span className="block font-semibold">{session.user.name}</span>
                <span className="block text-xs text-zinc-500">
                  {institution ? institution.name : role.replaceAll("_", " ")}
                </span>
              </span>
            </div>
          </header>
          <main className="space-y-6 px-6 py-8">{children}</main>
        </div>
      </div>
    </div>
  );
}
