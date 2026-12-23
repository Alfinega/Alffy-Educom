import type { Metadata } from "next";
import Link from "next/link";
import { desc, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireModule, requirePage } from "@/lib/auth";
import { myChildren } from "@/lib/parent-links";
import { openHealth } from "@/lib/pii";
import { describeChanges } from "@/lib/parent-requests";
import { ChangeForm } from "./change-form";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Correct details") };
}
const STATUS = { pending: "Waiting for the school", approved: "Changed", rejected: "Not changed" } as const;

/** Parents ask the school to correct their contact details or their child's (C-EDU-038). */
export default async function Changes() {
  const { t } = await getT();
  const ctx = await requirePage("portal");
  requireModule(ctx, "portal");
  const kids = await myChildren(ctx.school.id, ctx.user.id);
  const history = kids.length ? await db.select().from(s.profileChangeRequests).where(inArray(s.profileChangeRequests.studentId, kids.map((k) => k.st.id))).orderBy(desc(s.profileChangeRequests.createdAt)).limit(50) : [];
  const mine = history.filter((h) => kids.some((k) => k.g.id === h.guardianId));
  return (
    <div className="space-y-6">
      <div><Link href="/portal" className="text-sm text-stone-500">{t("← My children")}</Link>
        <h1 className="h1">{t("Correct details")}</h1>
        <p className="muted">{t("If something the school has is wrong or out of date, change it here. The school checks it before anything changes, and you'll get a notice when they answer.")}</p></div>
      {!kids.length && <div className="card muted">{t("No children are linked to your account as their parent or guardian.")}</div>}
      {kids.map(({ st, g }) => {
        const h = openHealth(st.health);
        const waiting = mine.find((r) => r.studentId === st.id && r.guardianId === g.id && r.status === "pending");
        return (
          <section key={`${st.id}-${g.id}`} className="card space-y-3">
            <h2 className="font-semibold">{st.firstName} {st.lastName} <span className="text-sm font-normal text-stone-500">{st.studentNo}</span></h2>
            {waiting ? <p className="text-sm text-amber-700">{t("Your change from")}{" "}{waiting.createdAt.toLocaleDateString("en-GB", { timeZone: "Africa/Kampala" })}{" "}{t("is with the school. You can send another once they answer.")}</p>
              : <ChangeForm studentId={st.id} v={{ name: g.name, phone: g.phone, email: g.email ?? "", occupation: g.occupation ?? "", studentPhone: st.phone ?? "", bloodGroup: h.bloodGroup ?? "", allergies: h.allergies ?? "", conditions: h.conditions ?? "", doctorContact: h.doctorContact ?? "" }} />}
            {mine.filter((r) => r.studentId === st.id).length > 0 && (
              <details className="text-sm"><summary className="cursor-pointer text-stone-500">{t("Earlier requests")}</summary>
                <ul className="mt-2 space-y-2">{mine.filter((r) => r.studentId === st.id).map((r) => (
                  <li key={r.id} className="border-b border-stone-100 pb-2 last:border-0">
                    <div className="text-xs text-stone-500">{r.createdAt.toLocaleDateString("en-GB", { timeZone: "Africa/Kampala" })} · {STATUS[r.status]}{r.reason ? ` · ${r.reason}` : ""}</div>
                    <div>{describeChanges(r.changes, openHealth(r.changes.health)).map((c) => `${c.label}: ${c.value}`).join(" · ")}</div>
                  </li>
                ))}</ul>
              </details>
            )}
          </section>
        );
      })}
    </div>
  );
}
