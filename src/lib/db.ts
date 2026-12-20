import { Pool } from "pg";

// One pool per server process (survives Next.js dev hot reloads).
const g = globalThis as unknown as { __pgPool?: Pool };

export function getPool(): Pool {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  g.__pgPool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
    ssl: process.env.PGSSL === "require" ? { rejectUnauthorized: false } : undefined,
  });
  return g.__pgPool;
}
