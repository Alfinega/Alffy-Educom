import { APP_SESSION_HEADER } from "@educom/brain/app";
import { API_URL } from "./config";

export class ApiError extends Error {
  constructor(message: string, public status: number, public signedOut = false, public offline = false) { super(message); }
}

/** Calls the EDUCOM server's app API. Throws ApiError; `offline` is set when the server couldn't be reached. */
export async function api<T>(path: string, opts: { method?: "GET" | "POST"; body?: unknown; session?: string | null; timeoutMs?: number } = {}): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 20_000);
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/app/${path}`, {
      method: opts.method ?? "GET",
      headers: {
        ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
        ...(opts.session ? { [APP_SESSION_HEADER]: opts.session } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: ctl.signal,
    });
  } catch {
    throw new ApiError("Can't reach EDUCOM. Check your connection.", 0, false, true);
  } finally {
    clearTimeout(timer);
  }
  const body = (await res.json().catch(() => null)) as (T & { error?: string; signedOut?: boolean }) | null;
  if (!res.ok) throw new ApiError(body?.error ?? `EDUCOM answered ${res.status}.`, res.status, !!body?.signedOut);
  return body as T;
}
