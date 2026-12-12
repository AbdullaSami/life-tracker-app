/**
 * Starting data. Safe to run more than once: it only inserts what is missing.
 *   npm run db:seed   (reads DATABASE_URL from .env.local)
 *
 * Courses come from db/seed-data/courses.json when that file exists
 * (the 17 courses of the Software Engineering Skills Comeback Plan sheet:
 * [{ phase, phaseName, title, provider?, platform?, hours?, url? }]).
 */
import { existsSync, readFileSync } from "node:fs";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { CA_EGYPT_RULES, CIB_RULES } from "@life/sms-parser";
import { openPglite } from "./pglite";
import { sql } from "drizzle-orm";
import * as schema from "./schema";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set (dashboard/.env.local)");
type SeedDb = Awaited<ReturnType<typeof openPglite>>;
let db: SeedDb;
const openDb = async (): Promise<SeedDb> =>
  url.startsWith("pglite:") ? openPglite(url.slice("pglite:".length)) : (drizzle(neon(url), { schema, casing: "snake_case" }) as unknown as SeedDb);

async function count(table: typeof schema.categories | typeof schema.jobs | typeof schema.banks | typeof schema.courses) {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(table);
  return row?.n ?? 0;
}

async function main() {
  db = await openDb();
  await db.insert(schema.settings).values({ id: 1 }).onConflictDoNothing();

  if ((await count(schema.categories)) === 0) {
    await db.insert(schema.categories).values([
      { name: "Food & groceries", icon: "shopping-basket", color: "#0E6B5C", sortOrder: 1 },
      { name: "Eating out", icon: "utensils", color: "#A8691A", sortOrder: 2 },
      { name: "Transport", icon: "car", color: "#2F5DA8", sortOrder: 3 },
      { name: "Bills & internet", icon: "wifi", color: "#5E6B67", isFixed: true, sortOrder: 4 },
      { name: "Rent", icon: "house", color: "#5E6B67", isFixed: true, sortOrder: 5 },
      { name: "Subscriptions", icon: "repeat", color: "#5E6B67", isFixed: true, sortOrder: 6 },
      { name: "Health", icon: "heart-pulse", color: "#B93C2A", sortOrder: 7 },
      { name: "Shopping", icon: "shopping-bag", color: "#A8691A", sortOrder: 8 },
      { name: "Learning", icon: "book-open", color: "#2F5DA8", sortOrder: 9 },
      { name: "Other", icon: "circle-dashed", color: "#5E6B67", sortOrder: 99 },
      { name: "Salary", kind: "income", icon: "briefcase", color: "#0E6B5C", sortOrder: 1 },
      { name: "Freelance", kind: "income", icon: "laptop", color: "#0E6B5C", sortOrder: 2 },
    ]);
    console.log("Added categories");
  }

  if ((await count(schema.jobs)) === 0) {
    await db.insert(schema.jobs).values([
      { name: "Splendid Ads", kind: "employment", color: "#0E6B5C", schedule: { days: [0, 1, 2, 3, 4], start: "09:00", end: "17:00" } },
      { name: "Out Of The Box", kind: "employment", color: "#2F5DA8", schedule: { days: [0, 2, 3], start: "19:00", end: "22:00" } },
      { name: "Freelance", kind: "freelance", color: "#A8691A" },
    ]);
    console.log("Added jobs");
  }

  if ((await count(schema.banks)) === 0) {
    await db.insert(schema.banks).values([
      { name: "CIB", color: "#2F5DA8", smsSenders: ["CIB"] },
      { name: "NBE", color: "#0E6B5C", smsSenders: ["NBE"] },
    ]);
    console.log("Added banks (add accounts and SMS sender names in Settings > Banks)");
  }

  // Starter parser rules for the Arabic messages, only for a bank that has none yet.
  const starterRules = async (bankName: string, sender: string, rules: typeof CIB_RULES) => {
    const [bank] = await db.select().from(schema.banks).where(sql`upper(${schema.banks.name}) = ${bankName.toUpperCase()} or ${sender}::text = any(${schema.banks.smsSenders})`).orderBy(schema.banks.createdAt).limit(1);
    if (!bank) return;
    const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.parserRules).where(sql`${schema.parserRules.bankId} = ${bank.id}`);
    if (n > 0) {
      // The bank already has rules: bring the starter ones (matched by name) up to date, e.g. ATM withdrawal became a cash withdrawal.
      for (const r of rules) {
        const [row] = await db.select().from(schema.parserRules).where(sql`${schema.parserRules.bankId} = ${bank.id} and ${schema.parserRules.name} = ${r.name}`).limit(1);
        if (!row || (row.action === r.action && row.pattern === r.pattern)) continue;
        await db.update(schema.parserRules).set({ action: r.action, pattern: r.pattern, priority: r.priority, sample: r.sample }).where(sql`${schema.parserRules.id} = ${row.id}`);
        console.log(`Updated the ${bankName} rule "${r.name}"`);
      }
      return;
    }
    await db.insert(schema.parserRules).values(rules.map((r) => ({ bankId: bank.id, name: r.name, pattern: r.pattern, action: r.action, priority: r.priority, sample: r.sample })));
    console.log(`Added ${rules.length} ${bankName} parser rules`);
  };
  const [ca] = await db.select().from(schema.banks).where(sql`upper(${schema.banks.name}) = 'CA EGYPT' or 'CAEGYPT' = any(${schema.banks.smsSenders})`).limit(1);
  if (!ca) {
    // Sender names are stored without punctuation: "CA-Egypt" -> "CAEGYPT"
    await db.insert(schema.banks).values({ name: "CA Egypt", color: "#007A4D", smsSenders: ["CAEGYPT"] });
    console.log("Added the CA Egypt bank (sender CA-Egypt)");
  }
  await starterRules("CIB", "CIB", CIB_RULES);
  await starterRules("CA Egypt", "CAEGYPT", CA_EGYPT_RULES);

  const [{ n: accountCount } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.accounts);
  if (accountCount === 0) {
    await db.insert(schema.accounts).values({ name: "Cash", kind: "cash", currency: "EGP" });
    console.log("Added a Cash account");
  }

  const coursesFile = new URL("./seed-data/courses.json", import.meta.url);
  if ((await count(schema.courses)) === 0 && existsSync(coursesFile)) {
    const rows = JSON.parse(readFileSync(coursesFile, "utf8")) as { phase: number; phaseName: string; title: string; provider?: string; platform?: string; hours?: number; url?: string }[];
    const position = new Map<number, number>();
    await db.insert(schema.courses).values(
      rows.map((r) => {
        const p = (position.get(r.phase) ?? 0) + 1;
        position.set(r.phase, p);
        return { phase: r.phase, phaseName: r.phaseName, position: p, title: r.title, provider: r.provider ?? null, platform: r.platform ?? null, hours: r.hours ?? null, url: r.url ?? null };
      }),
    );
    console.log(`Added ${rows.length} courses`);
  }

  console.log("Seed done");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
  console.error(err);
  process.exit(1);
});
