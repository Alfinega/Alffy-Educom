import type { Metadata } from "next";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { requireCtx } from "@/lib/auth";
import { feed, markRead } from "@/lib/notifications";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Notifications") };
}

async function readAll() {
  "use server";
  const ctx = await requireCtx();
  await markRead(ctx.user.id, "all");
  revalidatePath("/notifications");
}

export default async function NotificationsPage() {
  const { t } = await getT();
  const ctx = await requireCtx();
  const f = await feed(ctx.user.id, 100, t);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="h1">{t("Notifications")}</h1>
          <p className="muted">{t("Sign-ins, security changes and system notices for your account. Kept for 90 days.")}</p>
        </div>
        {f.unread > 0 && <form action={readAll}><button className="btn-secondary btn-sm">{t("Mark all read")}</button></form>}
      </div>
      <div className="card divide-y divide-stone-100 p-0">
        {!f.items.length && <p className="p-6 text-center text-sm text-stone-500">{t("Nothing yet.")}</p>}
        {f.items.map((i) => (
          <div key={i.id} className={`flex items-start gap-3 px-4 py-3 ${i.read ? "" : "bg-brand-50/60"}`}>
            {!i.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-600" aria-label={t("Unread")} />}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{i.title}</p>
              {i.body && <p className="text-sm text-stone-600">{i.body}</p>}
              <p className="text-xs text-stone-500">{new Date(i.createdAt).toLocaleString("en-GB", { timeZone: "Africa/Kampala", dateStyle: "medium", timeStyle: "short" })}{i.href && <> · <Link href={i.href} className="underline">{t("Open")}</Link></>}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
