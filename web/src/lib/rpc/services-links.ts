import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { LinkedAccountService } from "@educom/brain/api";
import { Forbidden } from "../auth";
import { browse, driveFiles, importLinked, linkSettings, linkStatus, repos, savedCopies, saveLinked, setLinkSettings, unlink } from "../office/links";
import { isProvider, type LinkSettings, type Provider } from "../office/links-rules";
import { noteText } from "../office/notes";
import { getFile } from "../workspace";
import { callOf, invalid, uuid } from "./auth";
import { fullFile, office } from "./services-office";

/* Linked accounts over the API (C-EDU-131). Same rules as the screens: lib/office/links.ts. */

const prov = (p: string): Provider => { if (!isProvider(p)) throw invalid("provider must be google or github"); return p; };
const opt = <T,>(v: T | null | undefined) => (v == null ? undefined : v);
const flat = (v: LinkSettings) => ({ googleStaff: v.google.staff, googleStudents: v.google.students, githubStaff: v.github.staff, githubStudents: v.github.students });
const PAGE = () => `${(process.env.BETTER_AUTH_URL || "https://educom.alfinega.com").replace(/\/$/, "")}/workspace/links`;

export function linkRoutes(r: ConnectRouter) {
  r.service(LinkedAccountService, {
    async listLinkedAccounts(_req, hc) {
      const all = await linkStatus(office(hc));
      return { accounts: all.map((a) => ({ provider: a.provider, name: a.name, linked: !!a.account && !a.ended, accountName: opt(a.account), ended: a.ended, linkedAt: a.linkedAt ? timestampFromDate(a.linkedAt) : undefined, unavailableReason: opt(a.refusal), linkUrl: PAGE() })) };
    },
    async unlinkAccount(req, hc) {
      await unlink(office(hc), prov(req.provider));
      return {};
    },
    async listLinkedDriveFiles(_req, hc) {
      return { files: (await driveFiles(office(hc))).map((f) => ({ id: f.id, name: f.name, mimeType: f.mimeType, url: opt(f.webViewLink) })) };
    },
    async listLinkedRepositories(_req, hc) {
      return { repositories: (await repos(office(hc))).map((x) => ({ name: x.name, private: x.private, canWrite: x.canPush })) };
    },
    async listRepositoryFolder(req, hc) {
      const list = await browse(office(hc), req.repository, req.path ?? "");
      return { entries: list.map((e) => ({ name: e.name, path: e.path, type: e.type === "dir" ? "folder" : "file", size: e.size })) };
    },
    async importLinkedFile(req, hc) {
      const ctx = office(hc), p = prov(req.provider);
      if (p === "google" && !req.fileId) throw invalid("file_id is required for google");
      if (p === "github" && (!req.repository || !req.path)) throw invalid("repository and path are required for github");
      const got = await importLinked(ctx, p === "google" ? { provider: p, id: req.fileId! } : { provider: p, repo: req.repository!, path: req.path! }, req.sheet);
      return { file: await fullFile(ctx, got.file.id), notes: got.notes.map((n) => noteText(n)), sheetNames: got.sheets, sheet: opt(got.sheet) };
    },
    async saveToLinkedAccount(req, hc) {
      return saveLinked(office(hc), { fileId: uuid(req.id, "id", true)!, provider: prov(req.provider), format: req.format, repo: req.repository, folder: req.folder, asNew: req.asNewCopy });
    },
    async listSavedCopies(req, hc) {
      const ctx = office(hc), f = await getFile(ctx, uuid(req.id, "id", true)!);
      return { copies: (await savedCopies(ctx, f.id)).map((c) => ({ provider: c.provider, name: c.name, url: c.url, format: c.format, fileVersion: c.fileVersion, savedAt: timestampFromDate(c.savedAt) })) };
    },
    async getLinkSettings(_req, hc) {
      const { ctx } = callOf(hc);
      if (!ctx.perms.has("settings.manage")) throw new Forbidden("Only school admins see who may link accounts.");
      return { settings: flat(linkSettings(ctx)) };
    },
    async setLinkSettings(req, hc) {
      const { ctx } = callOf(hc), v = req.settings;
      if (!v) throw invalid("settings is required");
      return { settings: flat(await setLinkSettings(ctx, { google: { staff: v.googleStaff, students: v.googleStudents }, github: { staff: v.githubStaff, students: v.githubStudents } })) };
    },
  });
}
