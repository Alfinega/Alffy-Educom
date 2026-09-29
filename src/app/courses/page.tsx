import Link from "next/link";
import { db } from "@/lib/db";
import { PageHero } from "@/components/page-hero";
import { SiteFooter } from "@/components/site-footer";
import { SiteNavbar } from "@/components/site-navbar";

export const dynamic = "force-dynamic";

export default async function CoursesCatalogPage() {
  let courses: {
    id: string;
    code: string;
    title: string;
    description: string | null;
    program: { name: string } | null;
  }[] = [];
  try {
    courses = await db.course.findMany({
      where: { status: "PUBLISHED" },
      orderBy: { createdAt: "desc" },
      take: 60,
      select: {
        id: true,
        code: true,
        title: true,
        description: true,
        program: { select: { name: true } },
      },
    });
  } catch {
    courses = [];
  }

  return (
    <div className="flex min-h-full flex-col">
      <SiteNavbar />
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12">
        <PageHero
          eyebrow="Course catalog"
          title="Browse courses"
          lede="Published courses across Educom institutions — from foundation classes to advanced programs. Sign in to enrol."
        />
        {courses.length === 0 ? (
          <p className="mt-8 rounded-2xl bg-zinc-100 p-6 text-sm text-zinc-600 dark:bg-white/5 dark:text-zinc-400">
            No published courses yet — institutions publish from their
            dashboards.{" "}
            <Link href="/platform" className="underline">
              See how the platform works
            </Link>
            .
          </p>
        ) : (
          <ul className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {courses.map((c) => (
              <li
                key={c.id}
                className="rounded-2xl bg-zinc-100 p-6 ring-1 ring-zinc-200 dark:bg-white/[0.04] dark:ring-white/10"
              >
                <p className="text-xs font-semibold tracking-widest text-violet-600 uppercase dark:text-violet-300">
                  {c.code}
                  {c.program ? ` · ${c.program.name}` : ""}
                </p>
                <h2 className="mt-1 font-semibold">{c.title}</h2>
                <p className="mt-1 line-clamp-3 text-sm text-zinc-600 dark:text-zinc-400">
                  {c.description ?? "No description yet."}
                </p>
                <Link
                  href="/signin"
                  className="mt-4 inline-block rounded-xl bg-violet-600 px-3 py-1.5 text-sm font-semibold text-white"
                >
                  Sign in to enrol
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
