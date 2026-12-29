import "server-only";
import { and, desc, eq, inArray, lt, or } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "./auth";
import { Forbidden } from "./auth";
import { audit } from "./audit";
import { UserError } from "./errors";
import { moderate } from "./moderation";
import { screen } from "./content-filter";
import { myEnrolment } from "./learning";
import { members } from "./people";
import { FILE_KINDS, OLD_KIND, VERSIONS_KEPT, canMake, cleanContent, emptyContent, roleFor, staleSave, textOf, titleRefusal, type FileKind, type Role } from "./workspace-rules";
import { extOf, openFile, type Opened } from "./office/files";
import { problemText } from "./office/notes";

/* Office suite files (C-EDU-084), shared by the workspace pages and the developer API. */

type File = typeof s.workspaceFiles.$inferSelect;
/** Everything that may be on record: what can be made now, and code files from before C-EDU-132. */
const STORED: FileKind[] = [...FILE_KINDS, "code"];

export function mayUseWorkspace(ctx: Ctx) {
  return ctx.perms.has("learning.teach") || ctx.perms.has("learning.study") || ctx.perms.has("hr.self");
}
function assertUse(ctx: Ctx) {
  if (!mayUseWorkspace(ctx)) throw new Forbidden("The office suite is for staff and students.");
}
const myStream = async (ctx: Ctx) => (ctx.perms.has("learning.study") ? (await myEnrolment(ctx))?.streamId ?? null : null);

async function sharesOf(fileIds: string[]) {
  return fileIds.length ? db.select().from(s.workspaceShares).where(inArray(s.workspaceShares.fileId, fileIds)) : [];
}

async function fileFor(ctx: Ctx, id: string) {
  assertUse(ctx);
  const f = await db.query.workspaceFiles.findFirst({ where: and(eq(s.workspaceFiles.id, id), eq(s.workspaceFiles.schoolId, ctx.school.id)) });
  if (!f) throw new UserError("File not found.");
  const shares = await sharesOf([f.id]);
  const role = roleFor({ ownerId: f.ownerId, userId: ctx.user.id, trashed: f.trashed, shares, myStreamId: await myStream(ctx) });
  if (!role) throw new UserError("File not found.");
  return { f, shares, role };
}

export async function listFiles(ctx: Ctx, kinds: FileKind[] = STORED) {
  assertUse(ctx);
  const stream = await myStream(ctx);
  const sharedIds = (await db.select({ id: s.workspaceShares.fileId }).from(s.workspaceShares)
    .where(stream ? or(eq(s.workspaceShares.userId, ctx.user.id), eq(s.workspaceShares.streamId, stream)) : eq(s.workspaceShares.userId, ctx.user.id))).map((r) => r.id);
  const rows = await db.select().from(s.workspaceFiles).where(and(eq(s.workspaceFiles.schoolId, ctx.school.id), inArray(s.workspaceFiles.kind, kinds),
    or(eq(s.workspaceFiles.ownerId, ctx.user.id), inArray(s.workspaceFiles.id, sharedIds.length ? sharedIds : ["00000000-0000-0000-0000-000000000000"]))))
    .orderBy(desc(s.workspaceFiles.updatedAt)).limit(300);
  const shares = await sharesOf(rows.map((r) => r.id));
  const names = await members(ctx.school.id, [...new Set(rows.map((r) => r.ownerId))]);
  return rows.map((f) => ({ ...summary(f), owner: names.get(f.ownerId)?.name ?? "Someone", role: roleFor({ ownerId: f.ownerId, userId: ctx.user.id, trashed: f.trashed, shares: shares.filter((x) => x.fileId === f.id), myStreamId: stream }) }))
    .filter((f) => f.role);
}

const summary = (f: File) => ({ id: f.id, kind: f.kind as FileKind, title: f.title, ownerId: f.ownerId, version: f.version, trashed: f.trashed, createdAt: f.createdAt, updatedAt: f.updatedAt });

export async function createFile(ctx: Ctx, kind: FileKind, title: string, content?: unknown, from?: string) {
  assertUse(ctx);
  if (!canMake(kind)) throw new UserError("Pick a document, spreadsheet, slides or design.");
  const t = titleRefusal(title);
  if (t) throw new UserError(t);
  const cleaned = cleanContent(kind, content ?? emptyContent(kind));
  if (!cleaned.ok) throw new UserError(cleaned.error);
  // A new file that arrives with words in it (opened from Word, or made over the API) is screened like any other save.
  const screened = content === undefined ? { title: await moderate(ctx, "workspace", title.trim()), content: cleaned.content } : await screenContent(ctx, kind, cleaned.content, title.trim());
  const [f] = await db.insert(s.workspaceFiles).values({ schoolId: ctx.school.id, ownerId: ctx.user.id, kind, title: screened.title, content: screened.content, updatedBy: ctx.user.id }).returning();
  await audit(ctx, "workspace.create", "workspace_file", f.id, { kind, title: screened.title, ...(from ? { from } : {}) });
  return f;
}

/** Opens a file made in another program as a new EDUCOM file (C-EDU-130). The bytes are read and let go; only the words and numbers are kept. */
export async function importFile(ctx: Ctx, v: { name: string; bytes: Uint8Array; title?: string | null; sheet?: string | null; from?: string }) {
  assertUse(ctx);
  let o: Opened;
  try { o = openFile(v.name, v.bytes, v.sheet || undefined); } catch (e) { const why = problemText(e); if (why) throw new UserError(why); throw e; }
  const file = await createFile(ctx, o.kind, v.title?.trim() || o.title, o.content, v.from ?? extOf(v.name));
  return { file, notes: o.notes, sheets: o.sheets ?? [], sheet: o.sheet ?? null };
}

export async function getFile(ctx: Ctx, id: string) {
  const { f, shares, role } = await fileFor(ctx, id);
  const names = await members(ctx.school.id, [f.ownerId, ...(role === "owner" ? shares.filter((x) => x.userId).map((x) => x.userId!) : [])]);
  const streams = role === "owner" && shares.some((x) => x.streamId) ? await db.select({ id: s.streams.id, name: s.streams.name, level: s.levels.name }).from(s.streams).innerJoin(s.levels, eq(s.levels.id, s.streams.levelId)).where(inArray(s.streams.id, shares.filter((x) => x.streamId).map((x) => x.streamId!))) : [];
  return {
    ...summary(f), content: f.content, role: role as Exclude<Role, null>, ownerName: names.get(f.ownerId)?.name ?? "Someone",
    shares: role === "owner" ? shares.map((x) => ({ id: x.id, userId: x.userId, streamId: x.streamId, role: x.role, name: x.userId ? names.get(x.userId)?.name ?? "Someone" : (() => { const st = streams.find((y) => y.id === x.streamId); return st ? `${st.level} ${st.name} (class)` : "A class"; })() })) : [],
  };
}

export async function saveFile(ctx: Ctx, id: string, v: { title?: string | null; content: unknown; baseVersion: number }) {
  const { f, role } = await fileFor(ctx, id);
  if (role === "view") throw new Forbidden("You can only read this file.");
  if (!canMake(f.kind)) throw new UserError(OLD_KIND);
  if (f.trashed) throw new UserError("This file is in the bin. Restore it first.");
  if (staleSave(v.baseVersion, f.version)) throw new UserError("Someone else saved this file since you opened it. Reload to see their changes, then make yours again.");
  const kind = f.kind as FileKind;
  const cleaned = cleanContent(kind, v.content);
  if (!cleaned.ok) throw new UserError(cleaned.error);
  if (v.title != null) { const t = titleRefusal(v.title); if (t) throw new UserError(t); }
  const screened = await screenContent(ctx, kind, cleaned.content, v.title?.trim() || f.title);
  return db.transaction(async (tx) => {
    const [row] = await tx.update(s.workspaceFiles).set({ content: screened.content, title: screened.title, version: f.version + 1, updatedAt: new Date(), updatedBy: ctx.user.id })
      .where(and(eq(s.workspaceFiles.id, f.id), eq(s.workspaceFiles.version, f.version))).returning();
    if (!row) throw new UserError("Someone else saved this file at the same moment. Reload and try again.");
    await tx.insert(s.workspaceVersions).values({ fileId: f.id, version: f.version, title: f.title, content: f.content, savedBy: f.updatedBy });
    const old = await tx.select({ v: s.workspaceVersions.version }).from(s.workspaceVersions).where(eq(s.workspaceVersions.fileId, f.id)).orderBy(desc(s.workspaceVersions.version)).offset(VERSIONS_KEPT).limit(1);
    if (old[0]) await tx.delete(s.workspaceVersions).where(and(eq(s.workspaceVersions.fileId, f.id), lt(s.workspaceVersions.version, old[0].v + 1)));
    return row;
  });
}

/** The school's content filter over everything in a file: blocked words stop the save, masked words are masked in place,
 *  and anything worrying is recorded for the safeguarding team. Each piece is checked only when the whole needs it. */
async function screenContent(ctx: Ctx, kind: FileKind, content: unknown, title: string) {
  const sec = ctx.school.settings.security, minor = ctx.perms.has("learning.study");
  const whole = screen(`${title} ${textOf(kind, content)}`, { strict: sec?.filterStrict, extraWords: sec?.filterExtraWords, minor });
  if (whole.action === "allow" && !whole.flag) return { title, content };
  const m = (x: string) => (x.trim() && !x.startsWith("=") ? moderate(ctx, "workspace", x, { minor }) : Promise.resolve(x));
  const o = content as Record<string, unknown>;
  const out = kind === "doc" ? { markdown: await m(String(o.markdown ?? "")) }
    : kind === "sheet" ? { cells: await Promise.all(((o.cells as string[][]) ?? []).map((row) => Promise.all(row.map(m)))) }
    : kind === "slides" ? { slides: await Promise.all(((o.slides as { title: string; points: string[]; layout: string }[]) ?? []).map(async (x) => ({ ...x, title: await m(x.title), points: await Promise.all(x.points.map(m)) }))) }
    : kind === "design" ? { ...o, shapes: await Promise.all(((o.shapes as { text: string }[]) ?? []).map(async (x) => ({ ...x, text: await m(x.text) }))) }
    : content;
  return { title: await m(title), content: out };
}

export async function shareFile(ctx: Ctx, id: string, v: { userId?: string | null; streamId?: string | null; role: "view" | "edit" }) {
  const { f, role } = await fileFor(ctx, id);
  if (role !== "owner") throw new Forbidden("Only the owner shares a file.");
  if (!canMake(f.kind)) throw new UserError(OLD_KIND);
  if (!!v.userId === !!v.streamId) throw new UserError("Share with one person or one class.");
  if (v.userId) {
    if (v.userId === ctx.user.id) throw new UserError("You already own this file.");
    if (!(await members(ctx.school.id, [v.userId])).size) throw new UserError("That person isn't in this school.");
  } else {
    if (!ctx.perms.has("learning.teach")) throw new Forbidden("Only teachers share with a whole class.");
    if (!(await db.query.streams.findFirst({ where: and(eq(s.streams.id, v.streamId!), eq(s.streams.schoolId, ctx.school.id)) }))) throw new UserError("Class not found.");
  }
  const target = v.userId ? eq(s.workspaceShares.userId, v.userId) : eq(s.workspaceShares.streamId, v.streamId!);
  const existing = await db.query.workspaceShares.findFirst({ where: and(eq(s.workspaceShares.fileId, f.id), target) });
  if (existing) await db.update(s.workspaceShares).set({ role: v.role }).where(eq(s.workspaceShares.id, existing.id));
  else await db.insert(s.workspaceShares).values({ fileId: f.id, userId: v.userId ?? null, streamId: v.streamId ?? null, role: v.role });
  await audit(ctx, "workspace.share", "workspace_file", f.id, { userId: v.userId ?? null, streamId: v.streamId ?? null, role: v.role });
}

export async function unshareFile(ctx: Ctx, id: string, shareId: string) {
  const { f, role } = await fileFor(ctx, id);
  if (role !== "owner") throw new Forbidden("Only the owner changes sharing.");
  const [gone] = await db.delete(s.workspaceShares).where(and(eq(s.workspaceShares.id, shareId), eq(s.workspaceShares.fileId, f.id))).returning();
  if (!gone) throw new UserError("That share is already gone.");
  await audit(ctx, "workspace.unshare", "workspace_file", f.id, { userId: gone.userId, streamId: gone.streamId });
}

export async function versionsOf(ctx: Ctx, id: string) {
  const { f } = await fileFor(ctx, id);
  const rows = await db.select({ id: s.workspaceVersions.id, version: s.workspaceVersions.version, title: s.workspaceVersions.title, savedBy: s.workspaceVersions.savedBy, savedAt: s.workspaceVersions.savedAt })
    .from(s.workspaceVersions).where(eq(s.workspaceVersions.fileId, f.id)).orderBy(desc(s.workspaceVersions.version));
  const names = await members(ctx.school.id, rows.map((r) => r.savedBy).filter((x): x is string => !!x));
  return rows.map((r) => ({ ...r, savedByName: r.savedBy ? names.get(r.savedBy)?.name ?? "Someone" : "Someone" }));
}

/** Puts an older version back as a new save, so nothing is lost. */
export async function restoreVersion(ctx: Ctx, id: string, versionId: string) {
  const { f } = await fileFor(ctx, id);
  const old = await db.query.workspaceVersions.findFirst({ where: and(eq(s.workspaceVersions.id, versionId), eq(s.workspaceVersions.fileId, f.id)) });
  if (!old) throw new UserError("That version is no longer kept.");
  return saveFile(ctx, id, { title: old.title, content: old.content, baseVersion: f.version });
}

export async function trashFile(ctx: Ctx, id: string, trashed: boolean) {
  const { f, role } = await fileFor(ctx, id);
  if (role !== "owner") throw new Forbidden("Only the owner moves a file to the bin.");
  const [row] = await db.update(s.workspaceFiles).set({ trashed }).where(eq(s.workspaceFiles.id, f.id)).returning();
  await audit(ctx, trashed ? "workspace.trash" : "workspace.restore", "workspace_file", f.id, {});
  return row;
}
