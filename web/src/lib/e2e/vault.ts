"use client";
/*
 * Keeps a person's opened chat key on this device (IndexedDB), as a key the browser can use but never export,
 * so the passcode is asked once per device. Safeguarding and platform keys are never kept: they live in memory only.
 */
const DB = "educom-chat", STORE = "keys";

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}
const id = (userId: string, fingerprint: string) => `${userId}:${fingerprint}`;

export async function cachedKey(userId: string, fingerprint: string): Promise<CryptoKey | null> {
  try { return (await tx<CryptoKey | undefined>("readonly", (s) => s.get(id(userId, fingerprint)))) ?? null; } catch { return null; }
}
export async function cacheKey(userId: string, fingerprint: string, key: CryptoKey) {
  if (key.extractable) throw new Error("Only non-exportable keys are kept on the device.");
  try { await tx("readwrite", (s) => s.put(key, id(userId, fingerprint))); } catch { /* private browsing: ask again next time */ }
}
export async function forgetKeys() {
  try { await tx("readwrite", (s) => s.clear()); } catch { /* nothing kept */ }
}
