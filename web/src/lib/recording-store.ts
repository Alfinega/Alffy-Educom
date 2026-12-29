import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DeleteObjectsCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { platformSwitch } from "./recording-rules";

/**
 * Where recorded lessons are kept (C-EDU-125): a PRIVATE bucket of their own on Cloudflare R2. Nothing in it has a
 * public address; every byte is read through EDUCOM, which checks who is asking. EDUCOM never makes the bucket itself.
 */
let client: S3Client | null = null;
const r2 = () => (client ??= new S3Client({
  region: "auto", endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID!, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY! },
}));
const Bucket = () => process.env.R2_RECORDINGS_BUCKET!;
const store = () => {
  const s = platformSwitch(process.env).store;
  if (!s) throw new Error("No private storage for recordings is set up.");
  return s;
};

const folder = (recordingId: string) => `recordings/${recordingId}`;
const key = (recordingId: string, seq: number) => `${folder(recordingId)}/${String(seq).padStart(6, "0")}`;
const local = (k: string) => join(process.env.RECORDINGS_DIR!, k);

export async function putPart(recordingId: string, seq: number, body: Buffer, mime: string) {
  const k = key(recordingId, seq);
  if (store() === "r2") { await r2().send(new PutObjectCommand({ Bucket: Bucket(), Key: k, Body: body, ContentType: mime })); return; }
  await mkdir(local(folder(recordingId)), { recursive: true });
  await writeFile(local(k), body);
}

export async function getPart(recordingId: string, seq: number): Promise<Uint8Array> {
  const k = key(recordingId, seq);
  if (store() === "r2") return (await r2().send(new GetObjectCommand({ Bucket: Bucket(), Key: k }))).Body!.transformToByteArray();
  return readFile(local(k));
}

/** Deletes every piece of one recording, including any that was stored but never written down. */
export async function deleteParts(recordingId: string) {
  if (store() === "folder") { await rm(local(folder(recordingId)), { recursive: true, force: true }); return; }
  for (;;) {
    const page = await r2().send(new ListObjectsV2Command({ Bucket: Bucket(), Prefix: `${folder(recordingId)}/` }));
    const keys = (page.Contents ?? []).map((c) => ({ Key: c.Key! }));
    if (!keys.length) return;
    const r = await r2().send(new DeleteObjectsCommand({ Bucket: Bucket(), Delete: { Objects: keys, Quiet: true } }));
    if (r.Errors?.length) throw new Error(`${r.Errors.length} pieces of a recording couldn't be deleted`);
  }
}
