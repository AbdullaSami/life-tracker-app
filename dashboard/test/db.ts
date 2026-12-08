import { openPglite } from "@/db/pglite";
import { setDbForTests, type Db } from "@/db";

/** Fresh in-memory Postgres with all migrations, installed as the app's database. */
export async function freshDb(): Promise<Db> {
  const db = await openPglite("memory");
  setDbForTests(db);
  return db;
}
