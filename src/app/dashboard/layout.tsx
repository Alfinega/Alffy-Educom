import Link from "next/link";
import { requireSession } from "@/lib/session";
import { SignOutButton } from "@/components/sign-out-button";
import type { Role } from "@/lib/permissions";

const NAV: { href: string; label: string; roles: Role[] }[] = [
  {
    href: "/dashboard/master",
    label: "Platform",
    roles: ["system_master", "system_admin", "system_operator"],
  },
  {
    href: "/dashboard/school",
    label: "School",
    roles: ["system_master", "system_admin", "institution_admin"],
  },
  {
    href: "/dashboard/staff",
    label: "Teaching",
    roles: ["hod", "staff"],
  },
  {
    href: "/dashboard/student",
    label: "Learning",
    roles: ["student"],
  },
  {
    href: "/dashboard/parent",
    label: "Family",
    roles: ["parent"],
  },
  { href: "/admin", label: "Admin", roles: ["system_master", "system_admin", "institution_admin"] },
];

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireSession();
  const role = session.user.role as Role;
  const links = NAV.filter((n) => n.roles.includes(role));
  return (
    <div className="min-h-full bg-zinc-50 font-sans dark:bg-black">
      <header className="border-b border-zinc-200 dark:border-zinc-800">
        <nav className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
          <div className="flex items-center gap-5">
            <Link
              href="/dashboard"
              className="font-semibold text-zinc-900 dark:text-zinc-50"
            >
              Dashboard
            </Link>
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="text-sm text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-50"
              >
                {l.label}
              </Link>
            ))}
            <Link
              href="/dashboard/settings"
              className="text-sm text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-50"
            >
              Settings
            </Link>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-zinc-500 sm:inline">
              {session.user.name} · {role.replaceAll("_", " ")}
            </span>
            <SignOutButton />
          </div>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">{children}</main>
    </div>
  );
}
