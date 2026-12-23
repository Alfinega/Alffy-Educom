import type { Metadata } from "next";
import { and, count, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requirePage } from "@/lib/auth";
import { activeYear, streamsOf, streamLabel } from "@/lib/queries";
import { CampusScene, type Block } from "./scene";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Campus 3D") };
}

const BLOCKS: { stage: string; name: string; color: string }[] = [
  { stage: "nursery", name: "Nursery block", color: "#f2b84b" },
  { stage: "primary", name: "Primary block", color: "#4b9be0" },
  { stage: "lower_secondary", name: "O-Level block", color: "#1f8a5b" },
  { stage: "upper_secondary", name: "A-Level block", color: "#8a5bd6" },
];

export default async function Campus() {
  const { t } = await getT();
  const ctx = await requirePage("students.view", "portal");
  const year = await activeYear(ctx.school.id);
  const streams = await streamsOf(ctx.school.id);
  const counts = year
    ? await db.select({ streamId: s.enrolments.streamId, n: count() }).from(s.enrolments)
        .where(and(eq(s.enrolments.yearId, year.id), eq(s.enrolments.schoolId, ctx.school.id), eq(s.enrolments.status, "active"))).groupBy(s.enrolments.streamId)
    : [];
  const byStream = new Map(counts.map((c) => [c.streamId, c.n]));
  const showCounts = ctx.perms.has("students.view");
  const blocks: Block[] = BLOCKS.map((b) => {
    const rooms = streams.filter((x) => x.stage === b.stage).map((x) => ({ label: streamLabel(x), students: showCounts ? byStream.get(x.id) ?? 0 : null, capacity: x.capacity }));
    return { ...b, rooms };
  }).filter((b) => b.rooms.length);

  return (
    <div className="space-y-4">
      <div><h1 className="h1">{t("Campus")}</h1><p className="muted">{t("A 3D view of")}{" "}{ctx.school.name}{t(". Each classroom is a room in its block; its fill shows enrolment against capacity. Click a block for details.")}</p></div>
      <CampusScene blocks={blocks} />
    </div>
  );
}
