import Link from "next/link";
import type { Ctx } from "@/lib/auth";
import { kampalaTime, upcomingFor } from "@/lib/online-classes";

/** Live and upcoming online classes for the portal: live ones first, with a Join button. */
export async function UpcomingOnlineClasses({ ctx }: { ctx: Ctx }) {
  const list = await upcomingFor(ctx);
  if (!list.length) return null;
  const live = list.filter((c) => c.status === "live");
  return (
    <div className={`card space-y-2 ${live.length ? "border-red-200" : ""}`} data-testid="portal-online-classes">
      <div className="flex justify-between"><h2 className="font-semibold">{live.length ? "Online class live now" : "Online classes coming up"}</h2><Link href="/online-classes" className="text-sm text-brand-700">All online classes</Link></div>
      {list.map((c) => (
        <div key={c.id} className="flex flex-wrap items-center gap-2 text-sm">
          {c.status === "live" ? <span className="badge bg-red-100 text-red-800">Live now</span> : <span className="text-xs text-stone-500">{kampalaTime(new Date(c.startsAt))}</span>}
          <span className="font-medium">{c.title}</span>
          <span className="text-stone-500">· {c.subject} · {c.audience}</span>
          <Link href={`/online-classes/${c.id}`} className={`ml-auto ${c.status === "live" ? "btn btn-sm" : "text-brand-700 underline"}`}>{c.status === "live" ? "Join" : "Details"}</Link>
        </div>
      ))}
    </div>
  );
}
