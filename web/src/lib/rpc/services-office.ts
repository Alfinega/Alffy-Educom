import "server-only";
import type { ConnectRouter } from "@connectrpc/connect";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { OfficeService } from "@educom/brain/api";
import { callOf, invalid, uuid } from "./auth";
import { createFile, getFile, listFiles, mayUseWorkspace, restoreVersion, saveFile, shareFile, trashFile, unshareFile, versionsOf } from "../workspace";
import { display, evaluate, MAX_COLS, MAX_ROWS } from "../sheet-eval";
import { FILE_KINDS, type FileKind } from "../workspace-rules";
import { exportFile } from "../workspace-export";

/* The office suite over the API (C-EDU-084). Same rules as the screens: lib/workspace.ts. */

type HC = Parameters<typeof callOf>[0];
function office(hc: HC) {
  const { ctx } = callOf(hc);
  if (!mayUseWorkspace(ctx)) throw invalid("The office suite is for staff and students.");
  return ctx;
}
const opt = <T,>(v: T | null | undefined) => (v == null ? undefined : v);
const json = (s: string | undefined, field: string) => {
  if (s == null || s === "") return undefined;
  try { return JSON.parse(s) as unknown; } catch { throw invalid(`${field} isn't valid JSON`); }
};
const kindOf = (k: string): FileKind => { if (!(FILE_KINDS as readonly string[]).includes(k)) throw invalid("kind must be doc, sheet, slides, code or design"); return k as FileKind; };
async function full(ctx: ReturnType<typeof office>, id: string) {
  const f = await getFile(ctx, id);
  return {
    id: f.id, kind: f.kind, title: f.title, ownerId: f.ownerId, ownerName: f.ownerName, role: f.role, version: f.version, trashed: f.trashed,
    createdAt: timestampFromDate(f.createdAt), updatedAt: timestampFromDate(f.updatedAt), contentJson: JSON.stringify(f.content),
    shares: f.shares.map((x) => ({ id: x.id, userId: opt(x.userId), classId: opt(x.streamId), name: x.name, role: x.role })),
  };
}

export function officeRoutes(r: ConnectRouter) {
  r.service(OfficeService, {
    async listFiles(req, hc) {
      const ctx = office(hc);
      const files = await listFiles(ctx, req.kind ? [kindOf(req.kind)] : [...FILE_KINDS]);
      return { files: files.map((f) => ({ id: f.id, kind: f.kind, title: f.title, ownerId: f.ownerId, ownerName: f.owner, role: f.role ?? "view", version: f.version, trashed: f.trashed, createdAt: timestampFromDate(f.createdAt), updatedAt: timestampFromDate(f.updatedAt), shares: [] })) };
    },
    async getFile(req, hc) {
      const ctx = office(hc);
      return { file: await full(ctx, uuid(req.id, "id", true)!) };
    },
    async createFile(req, hc) {
      const ctx = office(hc);
      const f = await createFile(ctx, kindOf(req.kind), req.title, json(req.contentJson, "content_json"));
      return { file: await full(ctx, f.id) };
    },
    async saveFile(req, hc) {
      const ctx = office(hc);
      const id = uuid(req.id, "id", true)!;
      const content = json(req.contentJson, "content_json");
      if (content === undefined) throw invalid("content_json is required");
      await saveFile(ctx, id, { title: req.title ?? null, content, baseVersion: req.baseVersion });
      return { file: await full(ctx, id) };
    },
    async shareFile(req, hc) {
      const ctx = office(hc);
      if (!["view", "edit"].includes(req.role)) throw invalid("role must be view or edit");
      const id = uuid(req.id, "id", true)!;
      await shareFile(ctx, id, { userId: uuid(req.userId, "user_id") ?? null, streamId: uuid(req.classId, "class_id") ?? null, role: req.role as "view" | "edit" });
      return { file: await full(ctx, id) };
    },
    async unshareFile(req, hc) {
      const ctx = office(hc);
      const id = uuid(req.id, "id", true)!;
      await unshareFile(ctx, id, uuid(req.shareId, "share_id", true)!);
      return { file: await full(ctx, id) };
    },
    async listFileVersions(req, hc) {
      const ctx = office(hc);
      const rows = await versionsOf(ctx, uuid(req.id, "id", true)!);
      return { versions: rows.map((v) => ({ id: v.id, version: v.version, title: v.title, savedByName: v.savedByName, savedAt: timestampFromDate(v.savedAt) })) };
    },
    async restoreFileVersion(req, hc) {
      const ctx = office(hc);
      const id = uuid(req.id, "id", true)!;
      await restoreVersion(ctx, id, uuid(req.versionId, "version_id", true)!);
      return { file: await full(ctx, id) };
    },
    async trashFile(req, hc) {
      const ctx = office(hc);
      const id = uuid(req.id, "id", true)!;
      await trashFile(ctx, id, req.trashed);
      return { file: await full(ctx, id) };
    },
    async exportFile(req, hc) {
      const ctx = office(hc);
      const f = await getFile(ctx, uuid(req.id, "id", true)!);
      return exportFile(f.kind as FileKind, f.title, f.content);
    },
    async evaluateSheet(req, hc) {
      office(hc);
      if (req.rows.length > MAX_ROWS || req.rows.some((x) => x.cells.length > MAX_COLS)) throw invalid(`At most ${MAX_ROWS} rows and ${MAX_COLS} columns`);
      return { rows: evaluate(req.rows.map((x) => x.cells)).map((row) => ({ cells: row.map(display) })) };
    },
  });
}
