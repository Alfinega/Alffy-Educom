import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { audit } from "@/lib/audit";
import { getCtx } from "@/lib/auth";
import { getT } from "@/lib/i18n";
import { exportCapRefusal, recordCapRefusal } from "@/lib/export-guard";
import { roster, streamsOf, termsOf, visibleStreamIds } from "@/lib/queries";
import { reportCards, schoolForLevel } from "@/lib/report-pdf";
import { renderReportCards } from "@/lib/report-pdf-render";
import { streamLabel } from "@/lib/queries";

export const runtime = "nodejs";

const query = z.object({ term: z.uuid(), stream: z.uuid().optional(), student: z.uuid().optional() }).refine((q) => q.stream || q.student, "Choose a class or a learner.");

const fileName = (v: string) => v.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");

/** Report cards as a PDF (C-EDU-036): one learner (staff who can see the class, the learner's linked parent, or the learner),
    or a whole class for bulk printing (staff who can see the class). Published results only, as on the report card page. */
export async function GET(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return new Response("Sign in first.", { status: 401 });
  const q = query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return new Response("Choose a term and a class or a learner.", { status: 400 });
  const term = (await termsOf(ctx.school.id)).find((t) => t.id === q.data.term);
  if (!term) return new Response("Not found.", { status: 404 });
  const streams = await streamsOf(ctx.school.id);
  const staff = ctx.perms.has("students.view") && !ctx.perms.has("portal");
  const visible = staff ? await visibleStreamIds(ctx) : null;

  let streamId: string;
  let ids: string[];
  if (q.data.student) {
    const st = await db.query.students.findFirst({ where: and(eq(s.students.id, q.data.student), eq(s.students.schoolId, ctx.school.id)) });
    if (!st) return new Response("Not found.", { status: 404 });
    let allowed = ctx.perms.has("students.view");
    if (!allowed && ctx.perms.has("portal")) {
      const link = await db.select({ id: s.guardians.id }).from(s.studentGuardians).innerJoin(s.guardians, eq(s.guardians.id, s.studentGuardians.guardianId))
        .where(and(eq(s.studentGuardians.studentId, st.id), eq(s.guardians.userId, ctx.user.id)));
      allowed = link.length > 0 || st.userId === ctx.user.id;
    }
    if (!allowed) return new Response("Not allowed.", { status: 403 });
    const enrol = await db.query.enrolments.findFirst({ where: and(eq(s.enrolments.studentId, st.id), eq(s.enrolments.yearId, term.yearId)), orderBy: desc(s.enrolments.admittedOn) });
    if (!enrol) return new Response("This learner wasn't in a class that year.", { status: 404 });
    if (staff && visible && !visible.includes(enrol.streamId)) return new Response("Not found.", { status: 404 });
    streamId = enrol.streamId;
    ids = [st.id];
  } else {
    if (!ctx.perms.has("students.view")) return new Response("Not allowed.", { status: 403 });
    if (visible && !visible.includes(q.data.stream!)) return new Response("Not found.", { status: 404 });
    streamId = q.data.stream!;
    ids = (await roster(streamId, term.yearId)).map((r) => r.id);
    const capped = await exportCapRefusal(ctx, "reports.pdf");
    if (capped) return capped;
    const tooMany = await recordCapRefusal(ctx, "reports.pdf", ids.length);
    if (tooMany) return new Response(tooMany, { status: 429 });
  }
  const stream = streams.find((x) => x.id === streamId);
  if (!stream) return new Response("Not found.", { status: 404 });
  const cards = await reportCards(ctx.school, stream, term, ids);
  const { t, dir } = await getT();
  const pdf = await renderReportCards(schoolForLevel(ctx.school, stream.levelId), streamLabel(stream), term, cards, { t, rtl: dir === "rtl" });
  await audit(ctx, "reports.pdf", q.data.student ? "student" : "stream", q.data.student ?? streamId, { term: `${term.name} ${term.year}`, learners: cards.length });
  const who = q.data.student && cards[0] ? `${cards[0].learner.lastName}-${cards[0].learner.firstName}` : `${stream.level}-${stream.name}`;
  return new Response(new Uint8Array(pdf), {
    headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="report-${fileName(`${who}-${term.name}-${term.year}`)}.pdf"`, "cache-control": "no-store" },
  });
}
