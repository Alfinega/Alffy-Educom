import "server-only";
/* Linked accounts (C-EDU-131), shared by the Office screens and the developer API. A link belongs to one person in one school.
   Its keys are sealed at rest and never leave the server, apart from Google's short-lived one that Google's own file picker needs. */
import { and, eq, lt } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Ctx } from "../auth";
import { Forbidden } from "../auth";
import { audit } from "../audit";
import { ageOn } from "../consent-rules";
import { UserError } from "../errors";
import { kampalaDay } from "../platform-pay-rules";
import { activeSwitches, assertFeature } from "../safety";
import { sealFor, unsealFor } from "../totp";
import { getFile, importFile, mayUseWorkspace } from "../workspace";
import { exportFile } from "../workspace-export";
import type { CodeContent, FileKind } from "../workspace-rules";
import { OFFICE_TYPE, extOf, safeName } from "./files";
import { LinkEnded, configured, driveCreate, driveList, driveMeta, driveRead, driveUpdate, exchange, githubList, githubName, githubRead, githubRepos, githubWrite, googleName, refresh, revoke, type Tokens } from "./links-api";
import { PROVIDERS, PROVIDER_NAME, cleanLinkSettings, cleanPath, driveName, linkRefusal, protectedPath, repoOk, saveFormats, type LinkSettings, type Provider } from "./links-rules";

const SEAL = "links";
type Row = typeof s.externalAccounts.$inferSelect;
const mine = (ctx: Ctx, p: Provider) => and(eq(s.externalAccounts.userId, ctx.user.id), eq(s.externalAccounts.schoolId, ctx.school.id), eq(s.externalAccounts.provider, p));

/* ---------- Who may ---------- */

export const linkSettings = (ctx: Ctx): LinkSettings => cleanLinkSettings(ctx.school.settings.links);
export async function setLinkSettings(ctx: Ctx, v: LinkSettings) {
  if (!ctx.perms.has("settings.manage")) throw new Forbidden("Only school admins change who may link accounts.");
  const links = cleanLinkSettings(v);
  await db.update(s.schools).set({ settings: { ...ctx.school.settings, links } }).where(eq(s.schools.id, ctx.school.id));
  await audit(ctx, "school.links.update", "school", ctx.school.id, links);
  return links;
}

async function refusals(ctx: Ctx): Promise<Record<Provider, string | null>> {
  const audience = !mayUseWorkspace(ctx) ? null : ctx.perms.has("learning.study") ? "student" as const : "staff" as const;
  let age: number | null = null, crossBorderRefused = false;
  if (audience === "student") {
    const st = await db.query.students.findFirst({ where: and(eq(s.students.userId, ctx.user.id), eq(s.students.schoolId, ctx.school.id)), columns: { consents: true, dateOfBirth: true } });
    age = st?.dateOfBirth ? ageOn(st.dateOfBirth, kampalaDay()) : null;
    crossBorderRefused = st?.consents?.crossBorderStorage === false;
  }
  const settings = linkSettings(ctx);
  const one = (provider: Provider) => linkRefusal({ provider, configured: configured(provider), settings, audience, age, crossBorderRefused, support: !!ctx.impersonation });
  return { google: one("google"), github: one("github") };
}
async function assertMay(ctx: Ctx, p: Provider) {
  const no = (await refusals(ctx))[p];
  if (no) throw new Forbidden(no);
  await assertFeature(ctx.school.id, "links");
}

/** Every service with where this person stands: linked or not, and why not when they can't. */
export async function linkStatus(ctx: Ctx) {
  const no = await refusals(ctx);
  const off = (await activeSwitches(ctx.school.id)).find((k) => k.feature === "links" || k.feature === "*");
  const rows = await db.select().from(s.externalAccounts).where(and(eq(s.externalAccounts.userId, ctx.user.id), eq(s.externalAccounts.schoolId, ctx.school.id)));
  return PROVIDERS.map((provider) => {
    const r = rows.find((x) => x.provider === provider);
    return { provider, name: PROVIDER_NAME[provider], refusal: no[provider] ?? (off ? "Linked accounts are switched off right now." : null), account: r?.accountName ?? null, ended: r?.status === "ended", linkedAt: r?.createdAt ?? null };
  });
}

/* ---------- Linking and unlinking ---------- */

export async function assertMayLink(ctx: Ctx, p: Provider) { await assertMay(ctx, p); }

/** Finishes the sign-in: swaps the code for keys, looks up whose account it is, and keeps the keys sealed. */
export async function finishLink(ctx: Ctx, p: Provider, code: string, verifier: string) {
  await assertMay(ctx, p);
  let t: Tokens, accountName: string;
  try { t = await exchange(p, code, verifier); accountName = (await (p === "google" ? googleName(t.access) : githubName(t.access))).slice(0, 200); }
  catch (e) { if (e instanceof LinkEnded) throw new UserError("That sign-in took too long or was already used. Try linking again."); throw e; }
  const v = { accountName, tokens: sealTokens(t), accessUntil: t.accessUntil, status: "ok" as const, updatedAt: new Date() };
  const [row] = await db.insert(s.externalAccounts).values({ schoolId: ctx.school.id, userId: ctx.user.id, provider: p, ...v })
    .onConflictDoUpdate({ target: [s.externalAccounts.userId, s.externalAccounts.schoolId, s.externalAccounts.provider], set: v }).returning();
  await audit(ctx, "workspace.link", "external_account", row.id, { provider: p });
  return row;
}

/** Works even when linking is switched off: a person can always take their account back. */
export async function unlink(ctx: Ctx, p: Provider) {
  const [row] = await db.delete(s.externalAccounts).where(mine(ctx, p)).returning();
  if (!row) throw new UserError(`${PROVIDER_NAME[p]} isn't linked.`);
  await db.delete(s.externalFiles).where(and(eq(s.externalFiles.userId, ctx.user.id), eq(s.externalFiles.provider, p)));
  await audit(ctx, "workspace.unlink", "external_account", row.id, { provider: p });
  await revoke(p, openTokens(row));
}

const sealTokens = (t: Tokens) => sealFor(SEAL, JSON.stringify([t.access, t.refresh]));
const openTokens = (r: Row): Tokens => { const [access, ref] = JSON.parse(unsealFor(SEAL, r.tokens)) as [string, string | null]; return { access, refresh: ref, accessUntil: r.accessUntil, refreshUntil: null }; };

/** A key that works now, renewed when it is about to run out. The row is locked while renewing, because GitHub's renewal key works once. */
async function accessFor(ctx: Ctx, p: Provider, stale?: string): Promise<string> {
  const ended = () => new UserError(`Your ${PROVIDER_NAME[p]} link has ended. Link it again under Office, Linked accounts.`);
  const out = await db.transaction(async (tx) => {
    const [r] = await tx.select().from(s.externalAccounts).where(mine(ctx, p)).for("update");
    if (!r) throw new UserError(`Link ${PROVIDER_NAME[p]} first, under Office, Linked accounts.`);
    if (r.status === "ended") throw ended();
    const t = openTokens(r);
    if (t.access !== stale && (!r.accessUntil || r.accessUntil.getTime() - Date.now() > 120_000)) return t.access;
    const end = async () => { await tx.update(s.externalAccounts).set({ status: "ended", updatedAt: new Date() }).where(eq(s.externalAccounts.id, r.id)); return null; };
    if (!t.refresh) return end();
    try {
      const n = await refresh(p, t.refresh);
      // Google keeps the old renewal key and sends no new one.
      await tx.update(s.externalAccounts).set({ tokens: sealTokens({ ...n, refresh: n.refresh ?? t.refresh }), accessUntil: n.accessUntil, updatedAt: new Date() }).where(eq(s.externalAccounts.id, r.id));
      return n.access;
    } catch (e) { if (e instanceof LinkEnded) return end(); throw e; }
  });
  if (!out) throw ended();
  return out;
}
/** Runs a call with the person's key; if the service says the key is no good, renews it once and tries again. */
async function using<T>(ctx: Ctx, p: Provider, fn: (token: string) => Promise<T>): Promise<T> {
  await assertMay(ctx, p);
  const t = await accessFor(ctx, p);
  try { return await fn(t); } catch (e) {
    if (!(e instanceof LinkEnded)) throw e;
    const again = await accessFor(ctx, p, t);
    try { return await fn(again); } catch (e2) {
      if (!(e2 instanceof LinkEnded)) throw e2;
      await db.update(s.externalAccounts).set({ status: "ended", updatedAt: new Date() }).where(mine(ctx, p));
      throw new UserError(`Your ${PROVIDER_NAME[p]} link has ended. Link it again under Office, Linked accounts.`);
    }
  }
}

/* ---------- Looking and opening ---------- */

/** Google's file picker runs in the person's browser and needs their short-lived key. It opens only files they pick. */
export const pickerToken = (ctx: Ctx) => using(ctx, "google", async (t) => { await googleName(t); return t; });
export const repos = (ctx: Ctx) => using(ctx, "github", githubRepos);
export const driveFiles = (ctx: Ctx) => using(ctx, "google", driveList);
export function browse(ctx: Ctx, repo: string, path: string) {
  const p = cleanPath(path);
  if (!repoOk(repo) || p == null) throw new UserError("Pick a repository and a folder from the list.");
  return using(ctx, "github", (t) => githubList(t, repo, p));
}

export type Source = { provider: "google"; id: string } | { provider: "github"; repo: string; path: string };
/** Opens a file from a linked account as a new EDUCOM file. The original is only read. */
export async function importLinked(ctx: Ctx, src: Source, sheet?: string | null) {
  const got = await using(ctx, src.provider, async (t) => {
    if (src.provider === "google") { const m = await driveMeta(t, src.id); if (m.trashed) throw new UserError("That file is in your Google Drive's bin. Restore it first."); return { name: driveName(m.name, m.mimeType), bytes: await driveRead(t, m) }; }
    const p = cleanPath(src.path);
    if (!repoOk(src.repo) || !p) throw new UserError("Pick a file from the repository.");
    return { name: p.split("/").pop()!, bytes: await githubRead(t, src.repo, p) };
  });
  return importFile(ctx, { ...got, sheet, from: `${src.provider}:${extOf(got.name)}` });
}

/* ---------- Saving out ---------- */

/** A code file as a plain page or script, without the sandbox EDUCOM runs it in. */
export function plainCode(c: CodeContent): string {
  if (c.lang === "js") return c.js;
  if (!c.css.trim() && !c.js.trim()) return c.html;
  return `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<style>\n${c.css.replace(/<\/style/gi, "<\\/style")}\n</style>\n</head>\n<body>\n${c.html}\n<script>\n${c.js.replace(/<\/script/gi, "<\\/script")}\n</script>\n</body>\n</html>\n`;
}
const MIME: Record<string, string> = { ...OFFICE_TYPE, md: "text/markdown", svg: "image/svg+xml", html: "text/html", js: "text/javascript" };
function outFile(kind: FileKind, title: string, content: unknown, format: string): { name: string; mime: string; bytes: Uint8Array } {
  const text = kind === "code" ? plainCode(content as CodeContent) : kind === "doc" && format === "md" ? String((content as { markdown?: string }).markdown ?? "") : null;
  return { name: `${safeName(title)}.${format}`, mime: MIME[format], bytes: text != null ? new TextEncoder().encode(text) : exportFile(kind, title, content, format).bytes };
}

export async function savedCopies(ctx: Ctx, fileId: string) {
  return db.select().from(s.externalFiles).where(and(eq(s.externalFiles.fileId, fileId), eq(s.externalFiles.userId, ctx.user.id)));
}

export type SaveTo = { fileId: string; provider: Provider; format?: string | null; /** GitHub only. */ repo?: string | null; folder?: string | null; /** Make a new copy even when this file was saved there before. */ asNew?: boolean };
/** Saves a copy to the person's own Drive or repository. The next save updates that same copy; EDUCOM never writes over a file it didn't make,
 *  or one that someone changed there since. */
export async function saveLinked(ctx: Ctx, v: SaveTo): Promise<{ url: string; name: string; updated: boolean }> {
  const f = await getFile(ctx, v.fileId), formats = saveFormats(v.provider, f.kind, f.content), format = v.format || formats[0];
  if (!formats.includes(format)) throw new UserError(`Choose ${formats.join(" or ")}.`);
  const out = outFile(f.kind, f.title, f.content, format);
  const before = v.asNew ? undefined : (await savedCopies(ctx, f.id)).find((x) => x.provider === v.provider && x.format === format && (v.provider === "google" || !v.repo || (x.externalId.startsWith(`${v.repo}/`) && (v.folder == null || dirOf(x.externalId.slice(v.repo.length + 1)) === cleanPath(v.folder)))));
  const r = await using(ctx, v.provider, async (t): Promise<{ id: string; url: string; revision: string; name: string; updated: boolean }> => {
    if (v.provider === "google") {
      if (before) {
        const now = await driveMeta(t, before.externalId).catch((e) => { if (e instanceof UserError) return null; throw e; });
        if (now && !now.trashed) {
          if (before.revision && now.headRevisionId && now.headRevisionId !== before.revision) throw new UserError("That copy was changed in Google Drive since EDUCOM saved it. Tick \"Save as a new copy\" to keep both.");
          const u = await driveUpdate(t, before.externalId, out.mime, out.bytes);
          return { id: u.id, url: u.webViewLink ?? "https://drive.google.com", revision: u.headRevisionId ?? "", name: u.name, updated: true };
        }
      }
      const c = await driveCreate(t, out.name, out.mime, out.bytes);
      return { id: c.id, url: c.webViewLink ?? "https://drive.google.com", revision: c.headRevisionId ?? "", name: c.name, updated: false };
    }
    const repo = v.repo || (before ? before.externalId.split("/").slice(0, 2).join("/") : ""), folder = cleanPath(v.folder ?? "");
    if (!repoOk(repo) || folder == null) throw new UserError("Pick a repository and a folder from the list.");
    const path = before ? before.externalId.slice(repo.length + 1) : [folder, out.name].filter(Boolean).join("/");
    if (protectedPath(path)) throw new UserError("EDUCOM doesn't save into a repository's .github folder.");
    if (!before && (await githubList(t, repo, folder).catch((e) => { if (e instanceof UserError) return []; throw e; })).some((x) => x.name === out.name)) throw new UserError(`${out.name} is already in that folder. Rename this file in EDUCOM, or pick another folder.`);
    const w = await githubWrite(t, repo, path, out.bytes, `${before ? "Update" : "Add"} ${path.split("/").pop()} from EDUCOM`, before?.revision || undefined);
    return { id: `${repo}/${path}`, url: w.url, revision: w.sha, name: path, updated: !!before };
  });
  const set = { url: r.url, name: r.name, revision: r.revision, fileVersion: f.version, savedAt: new Date() };
  await db.insert(s.externalFiles).values({ fileId: f.id, userId: ctx.user.id, provider: v.provider, format, externalId: r.id, ...set })
    .onConflictDoUpdate({ target: [s.externalFiles.fileId, s.externalFiles.userId, s.externalFiles.provider, s.externalFiles.externalId], set });
  await audit(ctx, "workspace.save_out", "workspace_file", f.id, { provider: v.provider, format, updated: r.updated });
  return { url: r.url, name: r.name, updated: r.updated };
}
const dirOf = (p: string) => p.split("/").slice(0, -1).join("/");

/** Daily: links nobody has used or renewed for six months are dropped, since their renewal keys have run out. */
export async function dropOldLinks(now = new Date()) {
  const gone = await db.delete(s.externalAccounts).where(lt(s.externalAccounts.updatedAt, new Date(now.getTime() - 185 * 86_400_000))).returning({ id: s.externalAccounts.id });
  return gone.length;
}
