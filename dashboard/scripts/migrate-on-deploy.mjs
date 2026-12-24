/**
 * Applies new database migrations (db/migrations) during a production build on Vercel, after `next build`
 * succeeds and before the deployment goes live. Migrations only add to the schema, so the site that is live
 * keeps working while this runs. If a migration fails, the build fails and the current deployment stays live.
 *
 * Preview builds skip it: they share the production database, and a branch must not change it.
 * Locally, run `npm run db:migrate` yourself.
 */
import { spawnSync } from "node:child_process";

if (process.env.VERCEL_ENV !== "production") {
  console.log(`Database migrations: skipped (VERCEL_ENV=${process.env.VERCEL_ENV ?? "unset"}, only production builds migrate).`);
  process.exit(0);
}
if (!process.env.DATABASE_URL) {
  console.error("Database migrations: DATABASE_URL is not set for this production build.");
  process.exit(1);
}

console.log("Database migrations: applying any new ones (drizzle-kit migrate)...");
const r = spawnSync("npx", ["--no-install", "drizzle-kit", "migrate"], { stdio: "inherit" });
if (r.status !== 0) {
  console.error("Database migrations failed, so this deployment stops here. The live site is unchanged.");
  process.exit(r.status ?? 1);
}
console.log("Database migrations: done.");
