// E2E auth smoke test. Assumes prod server on http://localhost:3100.
// Run from the repo root so dotenv picks up .env.
import "dotenv/config";
import { db } from "../src/lib/db";

const BASE = "http://localhost:3000";
const jar = new Map<string, string>();
const results: [string, boolean][] = [];
const cookie = () => [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");

function check(name: string, cond: boolean) {
  results.push([name, cond]);
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}`);
}

async function api(
  path: string,
  body?: unknown,
  method = "POST"
): Promise<{ status: number; data: unknown }> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    Origin: BASE, // real browsers always send Origin on POST
  };
  const c = cookie();
  if (c) headers.cookie = c;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  for (const sc of res.headers.getSetCookie()) {
    const [pair] = sc.split(";");
    const i = pair.indexOf("=");
    const k = pair.slice(0, i).trim();
    const v = pair.slice(i + 1).trim();
    if (!v) jar.delete(k);
    else jar.set(k, v);
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (res.status >= 400) console.log(`  -> ${method} ${path} ${res.status}:`, JSON.stringify(data)?.slice(0, 300));
  return { status: res.status, data };
}

async function signup(name: string, email: string, password: string) {
  const r = await api("/api/auth/sign-up/email", { name, email, password });
  check(`signup ${email} (${r.status})`, r.status === 200 || r.status === 201);
}

// fresh users
await db.user.deleteMany({ where: { email: { in: ["e2e-admin@x.test", "e2e-user@x.test"] } } });
await signup("E2E Admin", "e2e-admin@x.test", "correct-horse-12");
await signup("E2E User", "e2e-user@x.test", "correct-horse-12");
// mock mailer: verify manually + promote admin
await db.user.updateMany({
  where: { email: { in: ["e2e-admin@x.test", "e2e-user@x.test"] } },
  data: { emailVerified: true },
});
await db.user.update({
  where: { email: "e2e-admin@x.test" },
  data: { role: "system_master" },
});

// sign in as admin
jar.clear();
const s = await api("/api/auth/sign-in/email", {
  email: "e2e-admin@x.test",
  password: "correct-horse-12",
});
check(`admin signin (${s.status})`, s.status === 200);
const me = await api("/api/auth/get-session", undefined, "GET");
check(
  "session is system_master",
  me.status === 200 &&
    (me.data as { user?: { role?: string } })?.user?.role === "system_master"
);

// user without reason -> 400
const target = await db.user.findUnique({
  where: { email: "e2e-user@x.test" },
  select: { id: true },
});
const noReason = await api("/api/admin/impersonate", { userId: target!.id });
check(`impersonate w/o reason rejected (${noReason.status})`, noReason.status === 400);

// impersonate with reason -> 200
const imp = await api("/api/admin/impersonate", {
  userId: target!.id,
  reason: "e2e support ticket 123",
});
check(`impersonate with reason (${imp.status})`, imp.status === 200);
const impSession = await api("/api/auth/get-session", undefined, "GET");
const impData = impSession.data as {
  user?: { email?: string };
  session?: { impersonatedBy?: string };
};
check(
  "session is now the target + flagged",
  impData?.user?.email === "e2e-user@x.test" &&
    typeof impData?.session?.impersonatedBy === "string"
);
const auditRow = await db.auditLog.findFirst({
  where: { action: "auth.impersonate.start" },
  orderBy: { createdAt: "desc" },
});
check("impersonation audit row written", !!auditRow);

// stop impersonating
const stop = await api("/api/admin/stop-impersonate");
check(`stop impersonating (${stop.status})`, stop.status === 200);

// upward impersonation blocked: user cannot impersonate master
jar.clear();
await api("/api/auth/sign-in/email", {
  email: "e2e-user@x.test",
  password: "correct-horse-12",
});
const master = await db.user.findUnique({
  where: { email: "e2e-admin@x.test" },
  select: { id: true },
});
const up = await api("/api/admin/impersonate", {
  userId: master!.id,
  reason: "e2e evil attempt!!",
});
check(`upward impersonation blocked (${up.status})`, up.status === 403);

// ban user -> signin fails
jar.clear();
await api("/api/auth/sign-in/email", {
  email: "e2e-admin@x.test",
  password: "correct-horse-12",
});
const ban = await api("/api/admin/ban", { userId: target!.id });
check(`ban (${ban.status})`, ban.status === 200);
jar.clear();
const bannedSignin = await api("/api/auth/sign-in/email", {
  email: "e2e-user@x.test",
  password: "correct-horse-12",
});
check(
  `banned user cannot sign in (${bannedSignin.status})`,
  bannedSignin.status !== 200
);

// cleanup
await db.auditLog.deleteMany({
  where: { targetId: { in: [target!.id, master!.id] } },
});
await db.session.deleteMany({
  where: { user: { email: { in: ["e2e-admin@x.test", "e2e-user@x.test"] } } },
});
await db.account.deleteMany({
  where: { user: { email: { in: ["e2e-admin@x.test", "e2e-user@x.test"] } } },
});
await db.user.deleteMany({
  where: { email: { in: ["e2e-admin@x.test", "e2e-user@x.test"] } },
});
await db.$disconnect();

const failed = results.filter(([, ok]) => !ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
