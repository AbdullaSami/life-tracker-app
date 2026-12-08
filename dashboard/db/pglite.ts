import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "./schema";
import type { Db } from "./index";

/** Local or in-memory Postgres (PGlite) with all migrations applied. `dataDir` "" or "memory" = in memory. */
export async function openPglite(dataDir: string): Promise<Db> {
  const inMemory = !dataDir || dataDir === "memory";
  if (!inMemory) mkdirSync(dirname(dataDir), { recursive: true });
  const client = new PGlite(inMemory ? undefined : dataDir);
  const db = drizzle(client, { schema, casing: "snake_case" });
  await migrate(db, { migrationsFolder: join(process.cwd(), "db/migrations") });
  return db as unknown as Db;
}
