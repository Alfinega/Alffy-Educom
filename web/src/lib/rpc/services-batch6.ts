import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { and, asc, count, desc, eq, inArray, isNull, gt, max, or, type SQL } from "drizzle-orm";
import { ChatService, PeopleService, PrivacyService, YearService } from "@educom/brain/api";
import { db, schema as s } from "@/db";
import { callOf, invalid, notFound, page, pageInfo, uuid } from "./auth";
import { runAction, runFormAction } from "./bridge";
import { membersOf, myConversations } from "../chat";
import { activateYear, addYear } from "@/app/(app)/settings/actions";
import { addBreach, addRequest, markBreach, updateRequest } from "@/app/(app)/privacy/actions";

const ts = (d: Date | null | undefined) => (d ? timestampFromDate(d) : undefined);
const opt = <T>(v: T | null | undefined) => v ?? undefined;
const NONE = "00000000-0000-0000-0000-000000000000";
const DAY = /^\d{4}-\d{2}-\d{2}$/;
type HC = Parameters<typeof callOf>[0];
type Perm = Parameters<ReturnType<typeof callOf>["ctx"]["perms"]["has"]>[0];
const need = (hc: HC, perms: Perm[], what: string) => {
  const { ctx } = callOf(hc);
  if (!perms.some((p) => ctx.perms.has(p))) throw invalid(`${what} isn't open to this key's owner.`);
  return ctx;
};
const yearOut = (y: typeof s.academicYears.$inferSelect) => ({ id: y.id, name: y.name, startsOn: y.startsOn, endsOn: y.endsOn, isActive: y.isActive });
const requestOut = (r: typeof s.dataRequests.$inferSelect) => ({
  id: r.id, requesterName: r.requesterName, requesterContact: r.requesterContact, relation: r.relation, aboutName: opt(r.aboutName), kind: r.kind, details: r.details,
  receivedOn: r.receivedOn, dueOn: r.dueOn, status: r.status, outcome: opt(r.outcome), closedAt: ts(r.closedAt),
});
const breachOut = (b: typeof s.dataBreaches.$inferSelect) => ({
  id: b.id, discoveredAt: ts(b.discoveredAt), summary: b.summary, dataKinds: b.dataKinds, peopleAffected: opt(b.peopleAffected), containment: opt(b.containment),
  reportedToRegulatorAt: ts(b.reportedToRegulatorAt), peopleNotifiedAt: ts(b.peopleNotifiedAt), closedAt: ts(b.closedAt),
});

/** School years, data protection records, people and roles (read only) and chat details on the developer API (D-EDU-104, D-EDU-108). */
export function batch6Routes(r: ConnectRouter) {
  r.service(YearService, {
    async listYears(_req, hc) {
      const { ctx } = callOf(hc);
      return { years: (await db.select().from(s.academicYears).where(eq(s.academicYears.schoolId, ctx.school.id)).orderBy(desc(s.academicYears.startsOn))).map(yearOut) };
    },
    async addYear(req, hc) {
      const ctx = need(hc, ["settings.manage"], "School years");
      if (!DAY.test(req.startsOn) || !DAY.test(req.endsOn)) throw invalid("starts_on and ends_on are dates as YYYY-MM-DD.");
      if (await db.query.academicYears.findFirst({ where: and(eq(s.academicYears.schoolId, ctx.school.id), eq(s.academicYears.name, req.name.trim())) })) throw invalid("The school already has a year with that name.");
      const before = new Set((await db.select({ id: s.academicYears.id }).from(s.academicYears).where(eq(s.academicYears.schoolId, ctx.school.id))).map((x) => x.id));
      const note = await runAction(addYear, { name: req.name, startsOn: req.startsOn, endsOn: req.endsOn });
      const y = (await db.select().from(s.academicYears).where(eq(s.academicYears.schoolId, ctx.school.id))).find((x) => !before.has(x.id));
      if (!y) throw notFound("The year was saved but couldn't be read back.");
      return { year: yearOut(y), note };
    },
    async activateYear(req, hc) {
      const ctx = need(hc, ["settings.manage"], "School years");
      const id = uuid(req.yearId, "year_id", true)!;
      if (!(await db.query.academicYears.findFirst({ where: and(eq(s.academicYears.id, id), eq(s.academicYears.schoolId, ctx.school.id)) }))) throw notFound("No year with that id.");
      await runFormAction(activateYear, { id });
      return { year: yearOut((await db.query.academicYears.findFirst({ where: eq(s.academicYears.id, id) }))!) };
    },
  });

  r.service(PrivacyService, {
    async listDataRequests(req, hc) {
      const ctx = need(hc, ["settings.manage"], "Data protection records");
      if (req.status && !["open", "in_progress", "completed", "refused"].includes(req.status)) throw invalid("status must be open, in_progress, completed or refused.");
      const rows = await db.select().from(s.dataRequests).where(and(eq(s.dataRequests.schoolId, ctx.school.id), req.status ? eq(s.dataRequests.status, req.status as "open") : undefined)).orderBy(asc(s.dataRequests.dueOn));
      return { requests: rows.map(requestOut) };
    },
    async addDataRequest(req, hc) {
      const ctx = need(hc, ["settings.manage"], "Data protection records");
      if (!DAY.test(req.receivedOn)) throw invalid("received_on is a date as YYYY-MM-DD.");
      const before = new Set((await db.select({ id: s.dataRequests.id }).from(s.dataRequests).where(eq(s.dataRequests.schoolId, ctx.school.id))).map((x) => x.id));
      const note = await runAction(addRequest, { requesterName: req.requesterName, requesterContact: req.requesterContact, relation: req.relation, aboutName: req.aboutName ?? "", kind: req.kind, details: req.details, receivedOn: req.receivedOn });
      const row = (await db.select().from(s.dataRequests).where(eq(s.dataRequests.schoolId, ctx.school.id))).find((x) => !before.has(x.id));
      if (!row) throw notFound("The request was saved but couldn't be read back.");
      return { request: requestOut(row), note };
    },
    async updateDataRequest(req, hc) {
      const ctx = need(hc, ["settings.manage"], "Data protection records");
      const id = uuid(req.requestId, "request_id", true)!;
      await runAction(updateRequest, { id, status: req.status, outcome: req.outcome ?? "" });
      return { request: requestOut((await db.query.dataRequests.findFirst({ where: and(eq(s.dataRequests.id, id), eq(s.dataRequests.schoolId, ctx.school.id)) }))!) };
    },
    async listBreaches(_req, hc) {
      const ctx = need(hc, ["settings.manage"], "Data protection records");
      return { breaches: (await db.select().from(s.dataBreaches).where(eq(s.dataBreaches.schoolId, ctx.school.id)).orderBy(desc(s.dataBreaches.discoveredAt))).map(breachOut) };
    },
    async addBreach(req, hc) {
      const ctx = need(hc, ["settings.manage"], "Data protection records");
      const before = new Set((await db.select({ id: s.dataBreaches.id }).from(s.dataBreaches).where(eq(s.dataBreaches.schoolId, ctx.school.id))).map((x) => x.id));
      const note = await runAction(addBreach, { discoveredAt: req.discoveredAt, summary: req.summary, containment: req.containment ?? "", peopleAffected: req.peopleAffected == null ? "" : String(req.peopleAffected), dataKinds: req.dataKinds });
      const row = (await db.select().from(s.dataBreaches).where(eq(s.dataBreaches.schoolId, ctx.school.id))).find((x) => !before.has(x.id));
      if (!row) throw notFound("The breach was saved but couldn't be read back.");
      return { breach: breachOut(row), note };
    },
    async markBreach(req, hc) {
      const ctx = need(hc, ["settings.manage"], "Data protection records");
      const id = uuid(req.breachId, "breach_id", true)!;
      if (!["reported", "notified", "closed"].includes(req.step)) throw invalid("step must be reported, notified or closed.");
      await runAction(markBreach, { id, step: req.step });
      return { breach: breachOut((await db.query.dataBreaches.findFirst({ where: and(eq(s.dataBreaches.id, id), eq(s.dataBreaches.schoolId, ctx.school.id)) }))!) };
    },
  });

  r.service(PeopleService, {
    async listMembers(req, hc) {
      const ctx = need(hc, ["members.manage", "users.discipline"], "The people list"), p = page(req.page);
      const where: SQL[] = [eq(s.memberships.schoolId, ctx.school.id), isNull(s.users.deletedAt)];
      if (req.role) where.push(eq(s.memberships.role, req.role as "staff"));
      const [rows, [{ n }]] = await Promise.all([
        db.select({ m: s.memberships, u: s.users }).from(s.memberships).innerJoin(s.users, eq(s.users.id, s.memberships.userId)).where(and(...where)).orderBy(asc(s.users.name), asc(s.memberships.role)).limit(p.limit).offset(p.offset),
        db.select({ n: count() }).from(s.memberships).innerJoin(s.users, eq(s.users.id, s.memberships.userId)).where(and(...where)),
      ]);
      const mids = rows.map((x) => x.m.id).concat(NONE), uids = rows.map((x) => x.u.id).concat(NONE);
      const [custom, sanctions] = await Promise.all([
        db.select().from(s.membershipRoles).where(inArray(s.membershipRoles.membershipId, mids)),
        db.select({ u: s.userSanctions.userId, lvl: max(s.userSanctions.level) }).from(s.userSanctions)
          .where(and(inArray(s.userSanctions.userId, uids), isNull(s.userSanctions.liftedAt), or(isNull(s.userSanctions.expiresAt), gt(s.userSanctions.expiresAt, new Date())), or(isNull(s.userSanctions.schoolId), eq(s.userSanctions.schoolId, ctx.school.id))))
          .groupBy(s.userSanctions.userId),
      ]);
      return {
        members: rows.map(({ m, u }) => ({
          membershipId: m.id, userId: u.id, name: u.name, email: u.email.endsWith(".invalid") ? "" : u.email, role: m.role, department: opt(m.department), campusId: opt(m.campusId),
          customRoleIds: custom.filter((c) => c.membershipId === m.id).map((c) => c.roleId), restrictionLevel: sanctions.find((x) => x.u === u.id)?.lvl ?? 0,
        })),
        page: pageInfo(p, rows.length, n),
      };
    },
    async listRoles(_req, hc) {
      const ctx = need(hc, ["roles.manage", "members.manage"], "Roles");
      const roles = await db.select().from(s.customRoles).where(eq(s.customRoles.schoolId, ctx.school.id)).orderBy(s.customRoles.name);
      const counts = roles.length ? await db.select({ id: s.membershipRoles.roleId, n: count() }).from(s.membershipRoles).where(inArray(s.membershipRoles.roleId, roles.map((x) => x.id))).groupBy(s.membershipRoles.roleId) : [];
      return { roles: roles.map((x) => ({ id: x.id, name: x.name, description: opt(x.description), permissions: x.perms, memberCount: counts.find((c) => c.id === x.id)?.n ?? 0 })) };
    },
  });

  r.service(ChatService, {
    async listConversations(_req, hc) {
      const ctx = need(hc, ["chat.use"], "Chat");
      const mine = await myConversations(ctx);
      const ids = mine.map((x) => x.c.id);
      const [mem, last] = await Promise.all([
        membersOf(ids),
        ids.length ? db.select({ id: s.messages.conversationId, at: max(s.messages.createdAt) }).from(s.messages).where(and(inArray(s.messages.conversationId, ids), isNull(s.messages.hiddenAt))).groupBy(s.messages.conversationId) : [],
      ]);
      const lastAt = (id: string) => last.find((l) => l.id === id)?.at ?? null;
      return {
        conversations: mine.map(({ c, m }) => ({
          id: c.id, kind: c.kind, classId: opt(c.streamId), canPost: m.canPost,
          name: c.title ?? mem.filter((x) => x.conversationId === c.id && x.userId !== ctx.user.id).map((x) => x.name).join(", "),
          memberCount: mem.filter((x) => x.conversationId === c.id).length,
          unread: !!lastAt(c.id) && (!m.lastReadAt || lastAt(c.id)! > m.lastReadAt), lastActivityAt: ts(lastAt(c.id) ?? c.createdAt),
        })).sort((a, b) => Number(b.lastActivityAt!.seconds - a.lastActivityAt!.seconds)),
      };
    },
  });
}
