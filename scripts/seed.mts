// First-admin bootstrap: creates the System Master account.
// Usage: SEED_ADMIN_EMAIL=a@b.c SEED_ADMIN_NAME="..." SEED_ADMIN_PASSWORD="..." npm run db:seed
// Email verification is marked done (the owner provisions this account).
import "dotenv/config";
import { auth } from "../src/lib/auth";
import { db } from "../src/lib/db";

const email = process.env.SEED_ADMIN_EMAIL;
const name = process.env.SEED_ADMIN_NAME ?? "System Master";
const password = process.env.SEED_ADMIN_PASSWORD;

if (!email || !password) {
  console.error("Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD.");
  process.exit(1);
}
if (password.length < 12) {
  console.error("SEED_ADMIN_PASSWORD must be at least 12 characters.");
  process.exit(1);
}

const existing = await db.user.findUnique({ where: { email } });
if (existing) {
  await db.user.update({
    where: { email },
    data: { role: "system_master", emailVerified: true, isActive: true },
  });
  console.log(`Promoted ${email} to system_master.`);
} else {
  const res = await auth.api.signUpEmail({ body: { email, password, name } });
  await db.user.update({
    where: { id: (res as { user: { id: string } }).user.id },
    data: { role: "system_master", emailVerified: true, isActive: true },
  });
  console.log(`Created system_master ${email}.`);
}
await db.$disconnect();
