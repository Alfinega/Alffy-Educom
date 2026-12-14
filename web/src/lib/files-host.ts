/**
 * Where the app installers (apps/...) and over-the-air updates (ota/...) are stored. Visitors never see
 * this host: next.config.ts rewrites /download/files/... and /updates/files/... on this domain to it.
 *
 * R2_PUBLIC_URL is the Cloudflare R2 bucket's public r2.dev address. While it is empty, files stay in the
 * old Vercel Blob store. Writing to R2 also needs R2_ACCOUNT_ID, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY
 * in Vercel's environment variables (see src/lib/file-store.ts).
 */
export const R2_PUBLIC_URL = "https://pub-9d37f93f49ef456190bae552f936c978.r2.dev";
export const BLOB_PUBLIC_URL = "https://jf3sx2gdhifezmuz.public.blob.vercel-storage.com";
export const FILES_HOST = R2_PUBLIC_URL || BLOB_PUBLIC_URL;
