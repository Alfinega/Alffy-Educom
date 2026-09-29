import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import pg from "pg";

// Standard `pg` pool adapter — plain PostgreSQL wire protocol, no vendor
// lock-in (works against Neon today, any Postgres tomorrow).
// Pool is deliberately small with aggressive timeouts: safe for serverless
// runtimes and prevents hung connections from stalling requests.
const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error(
    "DATABASE_URL is not set. Copy `.env.example` to `.env` and fill it in."
  );
}

const pool = new pg.Pool({
  connectionString,
  max: 5,
  idleTimeoutMillis: 30000,
  // Generous: Neon free-tier compute sleeps when idle and cold starts can
  // take tens of seconds. Fail slow, not wrong.
  connectionTimeoutMillis: 60000,
});

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

// Single client across HMR reloads in dev; fresh client per server instance in prod.
export const db =
  globalForPrisma.prisma ?? new PrismaClient({ adapter: new PrismaPg(pool) });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
