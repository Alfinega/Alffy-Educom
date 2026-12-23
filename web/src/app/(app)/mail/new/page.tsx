import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/auth";
import { getMail, mailContacts, mayUseMail } from "@/lib/school-mail";
import { quoted, replySubject } from "@/lib/mail-rules";
import { ROLE_LABEL } from "@/lib/rbac";
import { Compose } from "./compose";
import { getT } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Write mail") };
}
const when = (d: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala" }).format(d);

export default async function NewMail({ searchParams }: { searchParams: Promise<{ reply?: string; all?: string; forward?: string; draft?: string; to?: string }> }) {
  const { t } = await getT();
  const ctx = await requireCtx();
  if (!mayUseMail(ctx)) redirect("/dashboard");
  const sp = await searchParams;
  const { people, classes } = await mailContacts(ctx);
  const uuid = /^[0-9a-f-]{36}$/;
  const init = { to: [] as string[], cc: [] as string[], subject: "", body: "", replyToId: null as string | null, draftId: null as string | null };
  try {
    if (sp.draft && uuid.test(sp.draft)) {
      const d = await getMail(ctx, sp.draft);
      if (d.draft) { const last = d.messages.at(-1)!; Object.assign(init, { to: d.draftTo?.to ?? [], cc: d.draftTo?.cc ?? [], subject: last.subject, body: last.body, replyToId: d.replyToId, draftId: d.id }); }
    } else if ((sp.reply && uuid.test(sp.reply)) || (sp.forward && uuid.test(sp.forward))) {
      const id = (sp.reply ?? sp.forward)!;
      const t = await getMail(ctx, id);
      const m = t.messages.find((x) => x.id === id) ?? t.messages.at(-1)!;
      const q = quoted(m.from, when(m.at), m.body);
      if (sp.reply) {
        const others = [...m.to, ...m.cc].map((x) => x.id).filter((x) => x !== ctx.user.id);
        Object.assign(init, { to: m.fromId === ctx.user.id ? m.to.map((x) => x.id) : [m.fromId], cc: sp.all === "1" ? others.filter((x) => x !== m.fromId) : [], subject: replySubject(m.subject, "re"), body: q, replyToId: m.id });
      } else Object.assign(init, { subject: replySubject(m.subject, "fwd"), body: q });
    } else if (sp.to && uuid.test(sp.to)) init.to = [sp.to];
  } catch { /* an unknown or unreadable message: start empty */ }
  return (
    <div className="space-y-4">
      <Link href="/mail" className="text-sm text-stone-500">{t("← Mail")}</Link>
      <h1 className="h1">{init.draftId ? t("Draft") : init.replyToId ? t("Reply") : t("Write mail")}</h1>
      {people.length ? <Compose people={people.map((p) => ({ userId: p.userId, name: p.name, role: ROLE_LABEL[p.role] }))} classes={classes} init={init} />
        : <p className="muted">{t("There's nobody you can write to yet.")}</p>}
    </div>
  );
}
