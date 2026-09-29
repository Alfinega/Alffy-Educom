// Provisioning flow test: master creates user -> forced password change.
// Run against prod server on :3000. Cleans up after itself.
import "dotenv/config";
import { db } from "../src/lib/db";

const BASE = "http://localhost:3000";
const jar = new Map<string, string>();
const results: [string, boolean][] = [];
function check(name: string, cond: boolean) {
  results.push([name, cond]);
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}`);
}
async function api(path: string, body?: unknown, method = "POST") {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    Origin: BASE,
  };
  const c = [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
  if (c) headers.cookie = c;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  for (const sc of res.headers.getSetCookie()) {
    const [pair] = sc.split(";");
    const i = pair.indexOf("=");
    const v = pair.slice(i + 1).trim();
    if (!v) jar.delete(pair.slice(0, i).trim());
    else jar.set(pair.slice(0, i).trim(), v);
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (res.status >= 400)
    console.log(`  -> ${path} ${res.status}:`, JSON.stringify(data)?.slice(0, 200));
  return { status: res.status, data };
}

// master signin (owner-provisioned account)
const s = await api("/api/auth/sign-in/email", {
  email: "educom@alfinega.com",
  password: "512@Educom.1",
});
check(`master signin (${s.status})`, s.status === 200);

// weak password rejected
const weak = await api("/api/admin/create-user", {
  name: "Weak",
  email: "weak@x.test",
  password: "short",
  role: "teacher",
});
check(`weak password rejected (${weak.status})`, weak.status === 400);

// create staff
const created = await api("/api/admin/create-user", {
  name: "Prov Test",
  email: "prov@x.test",
  password: "correct-horse-99",
  role: "teacher",
});
check(`create staff (${created.status})`, created.status === 200);
const row = await db.user.findUnique({ where: { email: "prov@x.test" } });
check(
  "provisioned flags (verified + must-change)",
  row?.emailVerified === true && row?.requiresPasswordChange === true && row?.role === "teacher"
);

// peer-role creation blocked (master creating master is allowed; staff test)
// sign in as the new staff user
jar.clear();
const su = await api("/api/auth/sign-in/email", {
  email: "prov@x.test",
  password: "correct-horse-99",
});
check(`provisioned user signin (${su.status})`, su.status === 200);

// change password + clear flag
const ch = await api("/api/auth/change-password", {
  currentPassword: "correct-horse-99",
  newPassword: "brand-new-horse-12",
  revokeOtherSessions: true,
});
check(`change password (${ch.status})`, ch.status === 200);
const cl = await api("/api/auth/clear-password-flag");
check(`clear flag (${cl.status})`, cl.status === 200);
const after = await db.user.findUnique({ where: { email: "prov@x.test" } });
check("flag cleared", after?.requiresPasswordChange === false);

// new password works
jar.clear();
const su2 = await api("/api/auth/sign-in/email", {
  email: "prov@x.test",
  password: "brand-new-horse-12",
});
check(`signin with new password (${su2.status})`, su2.status === 200);

// cleanup
const ids = (
  await db.user.findMany({
    where: { email: { in: ["prov@x.test", "weak@x.test"] } },
    select: { id: true },
  })
).map((u) => u.id);
await db.session.deleteMany({ where: { userId: { in: ids } } });
await db.account.deleteMany({ where: { userId: { in: ids } } });
await db.auditLog.deleteMany({ where: { targetId: { in: ids } } });
await db.user.deleteMany({ where: { id: { in: ids } } });
console.log("cleanup done");
await db.$disconnect();
const failed = results.filter(([, ok]) => !ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
