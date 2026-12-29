import "server-only";
/* The calls EDUCOM makes to Google and GitHub for linked accounts (C-EDU-131): sign-in, reading a file, saving a file.
   Hosts are fixed here; nothing a person types can change where a request goes. No token is ever logged. */
import { createHash, randomBytes } from "node:crypto";
import { UserError } from "../errors";
import { GOOGLE_EXPORT, googleAppId, type Provider } from "./links-rules";
import { OPEN_MAX_BYTES } from "./package";

/** Tests point this at a local stand-in. Ignored on Vercel, so no setting there can send keys anywhere else. */
const stand = () => (process.env.VERCEL ? undefined : process.env.LINKS_STAND_IN?.replace(/\/$/, ""));
const host = (name: string, real: string) => (stand() ? `${stand()}/${name}` : real);
const H = {
  gAuth: () => host("g-auth", "https://accounts.google.com/o/oauth2/v2/auth"), gToken: () => host("g-token", "https://oauth2.googleapis.com/token"), gRevoke: () => host("g-revoke", "https://oauth2.googleapis.com/revoke"),
  drive: () => host("drive", "https://www.googleapis.com/drive/v3"), upload: () => host("upload", "https://www.googleapis.com/upload/drive/v3"),
  ghAuth: () => host("gh-auth", "https://github.com/login/oauth/authorize"), ghToken: () => host("gh-token", "https://github.com/login/oauth/access_token"), gh: () => host("gh", "https://api.github.com"),
};

export const googleKeys = () => ({ id: process.env.GOOGLE_DRIVE_CLIENT_ID?.trim() ?? "", secret: process.env.GOOGLE_DRIVE_CLIENT_SECRET?.trim() ?? "", picker: process.env.GOOGLE_PICKER_API_KEY?.trim() ?? "" });
export const githubKeys = () => ({ id: process.env.GITHUB_APP_CLIENT_ID?.trim() ?? "", secret: process.env.GITHUB_APP_CLIENT_SECRET?.trim() ?? "", slug: process.env.GITHUB_APP_SLUG?.trim() ?? "" });
export function configured(p: Provider): boolean {
  if (p === "google") { const k = googleKeys(); return !!(k.id && k.secret && k.picker && googleAppId(k.id)); }
  const k = githubKeys();
  return !!(k.id && k.secret && /^[a-z0-9-]+$/i.test(k.slug));
}
export const anyConfigured = () => configured("google") || configured("github");
export const installUrl = () => `https://github.com/apps/${githubKeys().slug}/installations/new`;

const base = () => (process.env.BETTER_AUTH_URL || "https://educom.alfinega.com").replace(/\/$/, "");
/** The address to register with Google and GitHub. */
export const callbackUrl = (p: Provider) => `${base()}/api/links/${p}/callback`;

/* The one Drive permission EDUCOM asks for: files the person picks, and files EDUCOM made. It can't list or read the rest of their Drive. */
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";

export type Tokens = { access: string; refresh: string | null; accessUntil: Date | null; refreshUntil: Date | null };
export type StartState = { state: string; verifier: string };
export const newState = (): StartState => ({ state: randomBytes(24).toString("base64url"), verifier: randomBytes(48).toString("base64url") });

export function authorizeUrl(p: Provider, s: StartState): string {
  const challenge = createHash("sha256").update(s.verifier).digest("base64url");
  const common = { redirect_uri: callbackUrl(p), state: s.state, code_challenge: challenge, code_challenge_method: "S256" };
  const q = p === "google"
    ? { client_id: googleKeys().id, response_type: "code", scope: DRIVE_SCOPE, access_type: "offline", prompt: "consent select_account", ...common }
    : { client_id: githubKeys().id, prompt: "select_account", ...common };
  return `${p === "google" ? H.gAuth() : H.ghAuth()}?${new URLSearchParams(q)}`;
}

/** The link no longer works and has to be made again. */
export class LinkEnded extends Error {}
const BUSY = (p: Provider) => new UserError(`${p === "google" ? "Google Drive" : "GitHub"} isn't answering right now. Please try again in a minute.`);

async function call(p: Provider, url: string, init: RequestInit = {}): Promise<Response> {
  try { return await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(20_000) }); } catch { throw BUSY(p); }
}
const obj = async (r: Response) => ((await r.json().catch(() => null)) ?? {}) as Record<string, unknown>;

async function tokenCall(p: Provider, form: Record<string, string>): Promise<Tokens> {
  const k = p === "google" ? googleKeys() : githubKeys();
  const r = await call(p, p === "google" ? H.gToken() : H.ghToken(), { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" }, body: new URLSearchParams({ client_id: k.id, client_secret: k.secret, ...form }) });
  const b = await obj(r);
  if (typeof b.access_token !== "string") {
    // GitHub answers 200 with an error inside; Google answers 400. Either way a refused refresh means linking again.
    const why = String(b.error ?? r.status);
    if (r.status >= 500) throw BUSY(p);
    if (["invalid_grant", "bad_refresh_token", "bad_verification_code"].includes(why)) throw new LinkEnded(why);
    console.error("Linked account sign-in refused", p, why);
    throw new UserError(`${p === "google" ? "Google" : "GitHub"} didn't accept EDUCOM's sign-in. Tell your EDUCOM administrator.`);
  }
  const until = (sec: unknown) => (Number(sec) > 0 ? new Date(Date.now() + Number(sec) * 1000) : null);
  if (p === "google" && !String(b.scope ?? "").split(" ").includes(DRIVE_SCOPE) && form.grant_type === "authorization_code") throw new UserError("Google Drive wasn't linked, because the box for files wasn't ticked. Try again and tick it.");
  return { access: b.access_token, refresh: typeof b.refresh_token === "string" ? b.refresh_token : null, accessUntil: until(b.expires_in), refreshUntil: until(b.refresh_token_expires_in) };
}
export const exchange = (p: Provider, code: string, verifier: string) => tokenCall(p, { code, code_verifier: verifier, redirect_uri: callbackUrl(p), ...(p === "google" ? { grant_type: "authorization_code" } : {}) });
export const refresh = (p: Provider, token: string) => tokenCall(p, { grant_type: "refresh_token", refresh_token: token });

/** Tells the service to forget the link. Best effort: the person can also do it in their own account. */
export async function revoke(p: Provider, t: Tokens): Promise<void> {
  try {
    if (p === "google") { await call(p, H.gRevoke(), { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: t.refresh ?? t.access }) }); return; }
    const k = githubKeys();
    await call(p, `${H.gh()}/applications/${encodeURIComponent(k.id)}/grant`, { method: "DELETE", headers: { ...GH, authorization: `Basic ${Buffer.from(`${k.id}:${k.secret}`).toString("base64")}`, "content-type": "application/json" }, body: JSON.stringify({ access_token: t.access }) });
  } catch { /* the stored keys are deleted either way */ }
}

const GH = { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "EDUCOM" };
const auth = (t: string) => ({ authorization: `Bearer ${t}` });

/** Reads at most the size EDUCOM opens, so a huge file can't fill the server's memory. */
async function bytesOf(r: Response): Promise<Uint8Array> {
  const tooBig = () => new UserError(`That file is too big. EDUCOM opens files up to ${OPEN_MAX_BYTES / 1024 / 1024} MB.`);
  if (Number(r.headers.get("content-length") ?? 0) > OPEN_MAX_BYTES) { await r.body?.cancel(); throw tooBig(); }
  const parts: Uint8Array[] = [];
  let n = 0;
  if (r.body) for await (const c of r.body as unknown as AsyncIterable<Uint8Array>) { n += c.length; if (n > OPEN_MAX_BYTES) throw tooBig(); parts.push(c); }
  return new Uint8Array(Buffer.concat(parts));
}

/* ---------- Google Drive ---------- */

async function drive(t: string, url: string, init: RequestInit = {}, missing = "That file isn't in your Google Drive any more, or EDUCOM may not open it. Pick it again."): Promise<Response> {
  const r = await call("google", url, { ...init, headers: { ...auth(t), ...(init.headers as Record<string, string> | undefined) } });
  if (r.ok) return r;
  const reason = ((await obj(r)).error as { errors?: { reason?: string }[] } | undefined)?.errors?.[0]?.reason ?? "";
  if (r.status === 401) throw new LinkEnded("401");
  if (r.status === 404 || /appNotAuthorizedToFile/.test(reason)) throw new UserError(missing);
  if (reason === "storageQuotaExceeded") throw new UserError("Your Google Drive is full. Free some space and try again.");
  if (reason === "exportSizeLimitExceeded") throw new UserError("That Google file is too big for Google to hand over. Download it as an Office file and open it from your device.");
  if (r.status === 429 || r.status >= 500 || /rateLimit/i.test(reason)) throw BUSY("google");
  console.error("Google Drive refused a request", r.status, reason);
  throw new UserError("Google Drive refused that. Unlink it, link it again, and try once more.");
}
export async function googleName(t: string): Promise<string> {
  const u = (await obj(await drive(t, `${H.drive()}/about?fields=user(displayName,emailAddress)`))).user as { emailAddress?: string; displayName?: string } | undefined;
  return u?.emailAddress ?? u?.displayName ?? "Google Drive";
}
const FIELDS = "id,name,mimeType,size,webViewLink,headRevisionId,trashed";
export type DriveFile = { id: string; name: string; mimeType: string; webViewLink?: string; headRevisionId?: string; trashed?: boolean };
const driveId = (id: string) => { if (!/^[A-Za-z0-9_-]{10,120}$/.test(id)) throw new UserError("Pick a file from your Google Drive."); return id; };
export const driveMeta = async (t: string, id: string) => (await obj(await drive(t, `${H.drive()}/files/${driveId(id)}?fields=${FIELDS}&supportsAllDrives=true`))) as unknown as DriveFile;
/** Only the files this person has picked for EDUCOM or that EDUCOM made: that is all its permission shows. */
export const driveList = async (t: string) => ((await obj(await drive(t, `${H.drive()}/files?${new URLSearchParams({ pageSize: "50", orderBy: "modifiedTime desc", q: "trashed = false and mimeType != 'application/vnd.google-apps.folder'", fields: `files(${FIELDS})` })}`))).files ?? []) as DriveFile[];
export async function driveRead(t: string, f: DriveFile): Promise<Uint8Array> {
  const x = GOOGLE_EXPORT[f.mimeType], id = driveId(f.id);
  return bytesOf(await drive(t, x ? `${H.drive()}/files/${id}/export?mimeType=${encodeURIComponent(x.mime)}` : `${H.drive()}/files/${id}?alt=media&supportsAllDrives=true`));
}
export async function driveCreate(t: string, name: string, mime: string, bytes: Uint8Array): Promise<DriveFile> {
  const b = `educom-${randomBytes(12).toString("hex")}`;
  const body = Buffer.concat([Buffer.from(`--${b}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, mimeType: mime })}\r\n--${b}\r\ncontent-type: ${mime}\r\n\r\n`), Buffer.from(bytes), Buffer.from(`\r\n--${b}--`)]);
  return (await obj(await drive(t, `${H.upload()}/files?uploadType=multipart&fields=${FIELDS}`, { method: "POST", headers: { "content-type": `multipart/related; boundary=${b}` }, body }))) as unknown as DriveFile;
}
export const driveUpdate = async (t: string, id: string, mime: string, bytes: Uint8Array) =>
  (await obj(await drive(t, `${H.upload()}/files/${driveId(id)}?uploadType=media&fields=${FIELDS}`, { method: "PATCH", headers: { "content-type": mime }, body: Buffer.from(bytes) }))) as unknown as DriveFile;

/* ---------- GitHub ---------- */

async function gh(t: string, path: string, init: RequestInit = {}, o: { missing?: string; raw?: boolean } = {}): Promise<Response> {
  const r = await call("github", `${H.gh()}${path}`, { ...init, headers: { ...GH, ...auth(t), ...(o.raw ? { accept: "application/vnd.github.raw+json" } : {}), ...(init.headers as Record<string, string> | undefined) } });
  if (r.ok) return r;
  if (r.status === 401) throw new LinkEnded("401");
  if (r.status === 404) throw new UserError(o.missing ?? "GitHub can't find that. Check that EDUCOM may use the repository.");
  if (r.status === 409 || r.status === 422) throw new UserError("GitHub has a newer version of that file. Open it from GitHub, or save under another name.");
  if (r.status === 429 || r.status >= 500 || r.headers.get("x-ratelimit-remaining") === "0") throw BUSY("github");
  if (r.status === 403) throw new UserError("You or EDUCOM may not change that repository.");
  console.error("GitHub refused a request", r.status);
  throw new UserError("GitHub refused that. Unlink it, link it again, and try once more.");
}
const enc = (p: string) => p.split("/").map(encodeURIComponent).join("/");
export const githubName = async (t: string) => String((await obj(await gh(t, "/user"))).login ?? "GitHub");
export type Repo = { name: string; private: boolean; canPush: boolean };
/** The repositories the person chose when they installed the EDUCOM app on GitHub, and no others. */
export async function githubRepos(t: string): Promise<Repo[]> {
  const inst = ((await obj(await gh(t, "/user/installations?per_page=50"))).installations ?? []) as { id: number }[];
  const lists = await Promise.all(inst.slice(0, 20).map(async (i) => ((await obj(await gh(t, `/user/installations/${Number(i.id)}/repositories?per_page=100`))).repositories ?? []) as { full_name: string; private: boolean; permissions?: { push?: boolean } }[]));
  return lists.flat().map((r) => ({ name: r.full_name, private: r.private, canPush: !!r.permissions?.push })).sort((a, b) => a.name.localeCompare(b.name));
}
export type Entry = { name: string; path: string; type: "dir" | "file"; size: number; sha: string };
export async function githubList(t: string, repo: string, path: string): Promise<Entry[]> {
  const b = (await (await gh(t, `/repos/${enc(repo)}/contents/${enc(path)}`)).json().catch(() => [])) as Entry[] | Entry;
  if (!Array.isArray(b)) throw new UserError("That is a file, not a folder.");
  return b.filter((x) => x.type === "dir" || x.type === "file").map(({ name, path: p, type, size, sha }) => ({ name, path: p, type, size, sha })).sort((a, z) => (a.type === z.type ? a.name.localeCompare(z.name) : a.type === "dir" ? -1 : 1));
}
export const githubRead = async (t: string, repo: string, path: string) => bytesOf(await gh(t, `/repos/${enc(repo)}/contents/${enc(path)}`, {}, { raw: true, missing: "That file isn't in the repository any more." }));
/** Commits one file. Without `sha` GitHub refuses if a file is already there; with it, only if nobody changed the file since. */
export async function githubWrite(t: string, repo: string, path: string, bytes: Uint8Array, message: string, sha?: string): Promise<{ sha: string; url: string }> {
  const b = (await obj(await gh(t, `/repos/${enc(repo)}/contents/${enc(path)}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ message, content: Buffer.from(bytes).toString("base64"), ...(sha ? { sha } : {}) }) }))).content as { sha?: string; html_url?: string } | undefined;
  return { sha: b?.sha ?? "", url: b?.html_url ?? `https://github.com/${repo}` };
}
