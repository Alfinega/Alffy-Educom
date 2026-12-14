import "server-only";
import { del, list, put } from "@vercel/blob";
import { DeleteObjectsCommand, ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { R2_PUBLIC_URL } from "./files-host";

/**
 * Storage for the installers and app updates: Cloudflare R2 (free downloads) once R2_PUBLIC_URL is set
 * in files-host.ts and the R2_* keys are in Vercel, otherwise the old Vercel Blob store.
 */
const BUCKET = process.env.R2_BUCKET || "educom-downloads";

let client: S3Client | null = null;
function r2(): S3Client | null {
  const account = process.env.R2_ACCOUNT_ID;
  const key = process.env.R2_ACCESS_KEY_ID;
  const secret = process.env.R2_SECRET_ACCESS_KEY;
  if (!R2_PUBLIC_URL || !account || !key || !secret) return null;
  client ??= new S3Client({
    region: "auto",
    endpoint: `https://${account}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: key, secretAccessKey: secret },
  });
  return client;
}

/** True when files go to R2. */
export const usingR2 = () => r2() !== null;

type PutOptions = { contentType: string; maxAge: number };

/** Stores one file at `key`, replacing any file already there. Streams are uploaded in parts. */
export async function putFile(key: string, body: ReadableStream<Uint8Array> | Buffer | string, o: PutOptions): Promise<void> {
  const s3 = r2();
  if (!s3) {
    await put(key, body, {
      access: "public", addRandomSuffix: false, allowOverwrite: true, multipart: typeof body !== "string" && !Buffer.isBuffer(body),
      contentType: o.contentType, cacheControlMaxAge: o.maxAge,
    });
    return;
  }
  await new Upload({
    client: s3,
    params: { Bucket: BUCKET, Key: key, Body: body, ContentType: o.contentType, CacheControl: `public, max-age=${o.maxAge}` },
    partSize: 16 * 1024 * 1024,
    queueSize: 2,
  }).done();
}

/** Every key under `prefix`. */
async function listKeys(prefix: string): Promise<string[]> {
  const keys: string[] = [];
  const s3 = r2();
  if (!s3) {
    let cursor: string | undefined;
    do {
      const page = await list({ prefix, cursor, limit: 1000 });
      keys.push(...page.blobs.map((b) => b.pathname));
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return keys;
  }
  let token: string | undefined;
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket: BUCKET, Prefix: prefix, ContinuationToken: token }));
    keys.push(...(page.Contents ?? []).map((c) => c.Key!).filter(Boolean));
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return keys;
}

async function deleteKeys(keys: string[]): Promise<void> {
  const s3 = r2();
  for (let i = 0; i < keys.length; i += 100) {
    const batch = keys.slice(i, i + 100);
    if (s3) await s3.send(new DeleteObjectsCommand({ Bucket: BUCKET, Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true } }));
    else await del(batch);
  }
}

/**
 * Deletes everything under `prefix` except the folders named in `keep` (and files sitting right under
 * `prefix`, like apps/latest.json), so storage only holds the newest files.
 */
export async function pruneFiles(prefix: string, keep: string[]): Promise<number> {
  const keepSet = new Set(keep.filter(Boolean));
  const old = (await listKeys(prefix)).filter((key) => {
    const rest = key.slice(prefix.length);
    const slash = rest.indexOf("/");
    return slash > 0 && !keepSet.has(rest.slice(0, slash));
  });
  await deleteKeys(old);
  return old.length;
}
