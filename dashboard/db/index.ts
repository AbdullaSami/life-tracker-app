import "server-only";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";
import { env } from "@/lib/env";

/**
 * Database client.
 *  - Production: Neon over HTTP (DATABASE_URL=postgres://...).
 *  - Local without Neon: PGlite, Postgres in WebAssembly (DATABASE_URL=pglite:./.data/db).
 *    Migrations run automatically on first use.
 * Tests install their own PGlite database with setDbForTests().
 */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// One client per process, kept on globalThis: Next.js loads this module separately for pages and API
// routes, and two PGlite copies of the same local database would not see each other's writes.
const holder = globalThis as typeof globalThis & { __lifeDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  return (holder.__lifeDb ??= createDb());
}

export function setDbForTests(db: Db) {
  holder.__lifeDb = Promise.resolve(db);
}

async function createDb(): Promise<Db> {
  const url = env.DATABASE_URL();
  if (url.startsWith("pglite:")) {
    const { openPglite } = await import("./pglite");
    return openPglite(url.slice("pglite:".length));
  }
  const { neon } = await import("@neondatabase/serverless");
  const { drizzle } = await import("drizzle-orm/neon-http");
  return drizzle(neon(url), { schema, casing: "snake_case" }) as unknown as Db;
}

export { schema };
