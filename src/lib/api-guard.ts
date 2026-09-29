// Shared API guard: session + role allowlist + institution scoping.
// Master (platform-wide, institutionId null) may pass ?institutionId to scope;
// all other roles are pinned to their own institution.
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import type { Role } from "@/lib/permissions";
import { isValidRole } from "@/lib/permissions";

export type GuardOk = {
  user: { id: string; role: Role; institutionId: string | null; email: string };
};

export async function guard(
  req: Request,
  allowed?: Role[]
): Promise<{ ok: true; session: GuardOk } | { ok: false; response: NextResponse }> {
  const session = await auth.api.getSession({ headers: req.headers });
  const raw = session?.user as
    | { id?: string; role?: string; institutionId?: string | null; email?: string }
    | undefined;
  if (!session?.user || !raw?.id || !raw?.role || !isValidRole(raw.role)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  const role = raw.role as Role;
  if (allowed && !allowed.includes(role)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  }
  return {
    ok: true,
    session: {
      user: {
        id: raw.id,
        role,
        institutionId: raw.institutionId ?? null,
        email: raw.email ?? "",
      },
    },
  };
}

// Resolve the institution scope for a request. Non-master roles are pinned
// to their own institution; master/sysadmin may scope via ?institutionId or
// a body institutionId (validated by callers).
export function scopeInstitution(
  actor: GuardOk["user"],
  url: URL,
  bodyInstitutionId?: unknown
): { institutionId: string | null; error?: NextResponse } {
  if (actor.role === "system_master" || actor.role === "system_admin") {
    const q = url.searchParams.get("institutionId");
    const chosen =
      (typeof bodyInstitutionId === "string" && bodyInstitutionId) || q;
    return { institutionId: chosen ?? null };
  }
  if (!actor.institutionId) {
    return {
      institutionId: null,
      error: NextResponse.json(
        { error: "No institution attached to this account" },
        { status: 400 }
      ),
    };
  }
  return { institutionId: actor.institutionId };
}

export function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}
