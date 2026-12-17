import fs from "node:fs";
import path from "node:path";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { migrate as migrateNeon } from "drizzle-orm/neon-serverless/migrator";
import { neonConfig, Pool } from "@neondatabase/serverless";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type DB = PgDatabase<PgQueryResultHKT, typeof schema>;

/**
 * Production / shared: set DATABASE_URL to a Neon connection string.
 * Local dev without Neon: leave it unset and an embedded Postgres (PGlite)
 * is used, persisted under .data/pglite. Same schema, same SQL migrations.
 */
async function create(): Promise<DB> {
  const migrationsFolder = path.join(process.cwd(), "drizzle");
  if (process.env.DATABASE_URL) {
    neonConfig.webSocketConstructor = WebSocket;
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    const d = drizzleNeon(pool, { schema });
    if (process.env.AUTO_MIGRATE === "1") await migrateNeon(d, { migrationsFolder });
    return d as unknown as DB;
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = process.env.PGLITE_DIR ?? path.join(process.cwd(), ".data", "pglite");
  fs.mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir);
  const d = drizzlePglite(client, { schema });
  await migratePglite(d, { migrationsFolder });
  return d as unknown as DB;
}

const g = globalThis as unknown as { __dbPromise?: Promise<DB> };
/** Cached across hot reloads. */
export const getDb = (): Promise<DB> => {
  g.__dbPromise ??= create().catch((e) => {
    g.__dbPromise = undefined; // allow a retry instead of caching the failure
    throw e;
  });
  return g.__dbPromise;
};

export { schema };
