/**
 * Development only: fill a LOCAL database with a sample month (like the life-app-ui screens),
 * dated around today. Refuses to run against anything but PGlite.
 *   DATABASE_URL=pglite:./.data/db npm run db:sample
 */
import { sql } from "drizzle-orm";
import { addDays, addMonths, monthStart, todayIn } from "@life/domain";
import * as schema from "./schema";
import { openPglite } from "./pglite";
import { guessFromSms } from "@life/sms-parser";

const url = process.env.DATABASE_URL ?? "";
if (!url.startsWith("pglite:")) {
  console.error("db:sample only runs on a local PGlite database (DATABASE_URL=pglite:./.data/db).");
  process.exit(1);
}

async function main() {
  const db = await openPglite(url.slice("pglite:".length));
  const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.transactions);
  if (n > 0) return console.log("Transactions already exist; sample skipped.");

  const today = todayIn("Africa/Cairo");
  const first = monthStart(today);
  const at = (date: string, hh: number, mm = 0) => new Date(`${date}T${String(hh - 2).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00Z`);
  const cats = Object.fromEntries((await db.select().from(schema.categories)).map((c) => [c.name, c.id]));
  const banks = Object.fromEntries((await db.select().from(schema.banks)).map((b) => [b.name, b.id]));
  let [cash] = await db.select().from(schema.accounts).where(sql`kind = 'cash'`);
  if (!cash) [cash] = await db.insert(schema.accounts).values({ name: "Cash", kind: "cash" }).returning();
  const [cib] = await db.insert(schema.accounts).values({ name: "CIB current", kind: "bank", bankId: banks.CIB, last4: "4417", openingBalanceMinor: 1_250_000 }).returning();
  const [nbe] = await db.insert(schema.accounts).values({ name: "NBE savings", kind: "bank", bankId: banks.NBE, last4: "0921", isSavings: true }).returning();

  const day = (i: number) => addDays(first, i);
  const tx = (d: string, hh: number, mm: number, account: string, direction: "in" | "out" | "transfer", amount: number, category: string | null, merchant: string | null, source: "sms" | "manual" = "sms", to?: string) => ({
    accountId: account,
    direction,
    amountMinor: amount * 100,
    baseAmountMinor: amount * 100,
    currency: "EGP",
    categoryId: category ? cats[category] : null,
    merchant,
    occurredAt: at(d, hh, mm),
    source,
    transferAccountId: to ?? null,
  });
  const rows = [
    tx(day(0), 3, 0, cib!.id, "out", 260, "Subscriptions", "Netflix"),
    tx(day(0), 13, 20, cib!.id, "out", 300, "Food & groceries", "Carrefour Maadi"),
    tx(day(1), 9, 5, cib!.id, "out", 250, "Transport", "Uber"),
    tx(day(1), 18, 30, cib!.id, "out", 690, "Bills & internet", "WE"),
    tx(day(2), 21, 18, cib!.id, "out", 1100, "Eating out", "Talabat"),
    tx(day(2), 12, 0, cib!.id, "out", 550, "Food & groceries", "Carrefour Maadi"),
    tx(day(3), 9, 10, cib!.id, "out", 200, "Transport", "Uber"),
    tx(day(4), 14, 5, cash!.id, "out", 300, "Health", "El Ezaby Pharmacy", "manual"),
    tx(day(5), 10, 0, cib!.id, "transfer", 2000, null, null, "sms", nbe!.id),
    tx(day(5), 19, 40, cib!.id, "out", 1600, "Food & groceries", "Carrefour Maadi"),
    tx(day(6), 11, 2, cib!.id, "in", 14000, "Salary", "Salary, Splendid Ads"),
    tx(day(6), 14, 5, cash!.id, "out", 65, "Eating out", "Koshary El Tahrir", "manual"),
    tx(day(6), 16, 0, cib!.id, "out", 235, "Transport", "Uber"),
  ].filter((r) => r.occurredAt.toISOString().slice(0, 10) <= today);
  const inserted = await db.insert(schema.transactions).values(rows).returning();
  await db.insert(schema.budgets).values([
    { month: first, categoryId: cats["Food & groceries"]!, amountMinor: 350_000 },
    { month: first, categoryId: cats["Eating out"]!, amountMinor: 120_000 },
    { month: first, categoryId: cats["Transport"]!, amountMinor: 150_000 },
    { month: first, categoryId: cats["Health"]!, amountMinor: 100_000 },
    { month: first, categoryId: cats["Shopping"]!, amountMinor: 150_000 },
  ]);
  await db.insert(schema.savingsGoals).values([
    { name: "Emergency fund", targetMinor: 6_000_000, savedMinor: 1_800_000, monthlyMinor: 200_000 },
    { name: "New laptop", targetMinor: 4_500_000, savedMinor: 950_000, monthlyMinor: 0, targetDate: addDays(first, 200) },
  ]);
  await db.update(schema.settings).set({ expectedMonthlyIncomeMinor: 1_400_000 });

  // Bank SMS: sender names, the handoff's rules, and two messages waiting for review
  await db.update(schema.banks).set({ smsSenders: ["CIB", "CIBEG"] }).where(sql`name = 'CIB'`);
  await db.update(schema.banks).set({ name: "National Bank of Egypt", smsSenders: ["NBE"] }).where(sql`name = 'NBE'`);
  await db.insert(schema.parserRules).values([
    { bankId: banks.CIB!, name: "Card purchase", action: "out", priority: 1, matchCount: 412, pattern: String.raw`Purchase of (?<currency>[A-Z]{3}) (?<amount>[\d,.]+) at (?<merchant>.+) on card ending (?<last4>\d{4})`, sample: "Purchase of EGP 1,250.00 at AMAZON EG on card ending 4417 on 08/12 12:31. Available balance EGP 18,402.55" },
    { bankId: banks.CIB!, name: "Salary and transfers in", action: "in", priority: 2, matchCount: 38, pattern: String.raw`credited with (?<currency>[A-Z]{3}) (?<amount>[\d,.]+)` },
    { bankId: banks.NBE!, name: "Card purchase", action: "out", priority: 1, matchCount: 96, pattern: String.raw`Trx of (?<amount>[\d,.]+) (?<currency>[A-Z]{3}) at (?<merchant>.+)` },
    { bankId: banks.NBE!, name: "One-time passwords", action: "ignore", priority: 0, pattern: "(OTP|one time password)" },
  ]);
  const waiting = [
    { sender: "CIB", bankId: banks.CIB!, body: "Card 4417: payment of EGP 1,250.00 to AMAZON EG. Available balance EGP 18,402.55", at: at(today, 12, 31), accountId: cib!.id },
    { sender: "NBE", bankId: banks.NBE!, body: "Your a/c **0921 was credited with USD 300.00 Ref 88213", at: at(addDays(today, -1), 9, 0), accountId: nbe!.id },
  ];
  for (const [i, w] of waiting.entries()) {
    const g = guessFromSms(w.body);
    await db.insert(schema.smsMessages).values({ sender: w.sender, bankId: w.bankId, body: w.body, receivedAt: w.at, dedupeHash: `sample-${i}`, status: "needs_review", suggestion: { direction: g.direction, amountMinor: g.amountMinor, currency: g.currency, merchant: g.merchant, last4: g.last4, balanceMinor: g.balanceMinor, accountId: w.accountId, categoryId: g.merchant ? cats["Shopping"] : cats["Freelance"], from: "guess", reason: "No rule matched" } });
  }

  // Overview / Home: a reminder, a bill due soon, tasks, sample courses and portfolio messages
  const at15 = at(today, 15);
  await db.insert(schema.reminders).values({ title: "Call with Silver Screen client", dueAt: at15 });
  // Subscriptions and bills as in the handoff: Netflix matched from the 1st's SMS at a new price
  const subRow = (name: string, kind: "bill" | "subscription", amount: number, due: string, extra: Partial<typeof schema.subscriptions.$inferInsert> = {}) => ({
    name,
    kind,
    amountMinor: amount * 100,
    nextDueOn: due,
    anchorDay: Number(due.slice(8, 10)),
    ...extra,
  });
  const subs = await db
    .insert(schema.subscriptions)
    .values([
      subRow("Internet, WE", "bill", 690, addDays(today, 3), { accountId: cib!.id, categoryId: cats["Bills & internet"] ?? null, merchantMatch: "WE" }),
      subRow("Electricity", "bill", 540, addDays(today, 7), { accountId: cash!.id, categoryId: cats["Bills & internet"] ?? null, amountVaries: true }),
      subRow("Netflix", "subscription", 240, addMonths(first, 1), { accountId: cib!.id, categoryId: cats["Subscriptions"] ?? null, merchantMatch: "NETFLIX", lastChargedMinor: 26_000 }),
      subRow("iCloud+ 50 GB", "subscription", 50, addDays(today, 13), { categoryId: cats["Subscriptions"] ?? null }),
      subRow("Spotify Premium", "subscription", 100, addDays(today, 19), { accountId: cib!.id, categoryId: cats["Subscriptions"] ?? null, merchantMatch: "SPOTIFY", trialEndsOn: addDays(today, 19) }),
      subRow("Domain yourdomain.dev", "subscription", 850, addMonths(today, 3), { cycle: "yearly", accountId: nbe!.id, categoryId: cats["Subscriptions"] ?? null }),
    ])
    .returning();
  const sub = (name: string) => subs.find((x) => x.name === name)!;
  const txOf = (merchant: string) => inserted.find((t) => t.merchant === merchant);
  const payments: (typeof schema.subscriptionPayments.$inferInsert)[] = [
    { subscriptionId: sub("Domain yourdomain.dev").id, amountMinor: 85_000, paidOn: addMonths(today, -9), dueOn: addMonths(today, -9) },
  ];
  const netflixTx = txOf("Netflix");
  if (netflixTx) payments.push({ subscriptionId: sub("Netflix").id, transactionId: netflixTx.id, amountMinor: 26_000, paidOn: first, dueOn: first, matched: true });
  const weTx = txOf("WE");
  if (weTx) payments.push({ subscriptionId: sub("Internet, WE").id, transactionId: weTx.id, amountMinor: 69_000, paidOn: day(1), dueOn: addMonths(addDays(today, 3), -1), matched: true });
  await db.insert(schema.subscriptionPayments).values(payments);
  const [freelance, ootb] = await db.insert(schema.projects).values([{ name: "Silver Screen website", area: "freelance" }, { name: "Out Of The Box", area: "work" }]).returning();
  await db.insert(schema.tasks).values([
    { title: "Send Silver Screen homepage draft", projectId: freelance!.id, dueAt: at15 },
    { title: "Fix treasury balance report", projectId: ootb!.id, dueAt: at(addDays(today, -1), 10) },
    { title: "Reply to Sara Mansour", projectId: freelance!.id, dueAt: at(today, 18) },
  ]);
  const courseRows = await db.insert(schema.courses).values([
    { phase: 1, phaseName: "CS foundations", position: 1, title: "Computer science basics", status: "done" },
    { phase: 1, phaseName: "CS foundations", position: 2, title: "Data structures", status: "done" },
    { phase: 1, phaseName: "CS foundations", position: 3, title: "Algorithms", status: "done" },
    { phase: 1, phaseName: "CS foundations", position: 4, title: "Master the Coding Interview", status: "in_progress", notes: "Section 7 of 18" },
    { phase: 2, phaseName: "Engineering craft", position: 1, title: "Clean code" },
    { phase: 3, phaseName: "Data and security", position: 1, title: "Databases" },
    { phase: 4, phaseName: "Systems and infrastructure", position: 1, title: "Networking" },
  ]).returning();
  await db.insert(schema.studySessions).values({ courseId: courseRows[3]!.id, minutes: 270, studiedOn: today });
  const [site] = await db.insert(schema.contactSites).values({ domain: "yourdomain.dev", name: "Portfolio" }).returning();
  const msg = (name: string, email: string, body: string, createdAt: Date, extra: Partial<typeof schema.contactMessages.$inferInsert> = {}) => ({ siteId: site!.id, name, email, body, createdAt, page: "/contact", ...extra });
  await db.insert(schema.contactMessages).values([
    msg("Sara Mansour", "sara.mansour@example.com", "Hi Abdulla, I saw your portfolio and we need a booking site in Arabic and English for two branches in Nasr City and New Cairo. Patients should pick a doctor and a time, and we want reminders by WhatsApp. Could we talk this week?", at(today, 10, 24), { projectType: "Website for a dental clinic", budget: "20–40k EGP", company: "Smile Dental Clinics" }),
    msg("Omar Khaled", "omar@example.com", "We are launching a compound in Riyadh next month and need a fast landing page with a lead form…", at(addDays(today, -1), 18), { projectType: "Landing page for a property launch", budget: "5,000 SAR" }),
    msg("Lina Haddad", "lina@example.com", "Thanks for the call. Sending the scope document as discussed, with the three modules we need first…", at(addDays(today, -6), 11), { projectType: "Vue dashboard, part-time contract", status: "read" }),
    msg("Youssef Adel", "youssef@example.com", "Did you build the shipping CRM on your portfolio alone or with a team? We have something similar…", at(addDays(today, -10), 16), { projectType: "Question about your Laravel CRM work", status: "replied" }),
    msg("Cheap SEO", "seo@example.com", "Rank #1 on Google http://a.example http://b.example http://c.example http://d.example", at(addDays(today, -2), 3), { status: "spam" }),
  ]);
  console.log(`Sample month added: ${rows.length} transactions, 5 budgets, 2 savings goals.`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
  console.error(e);
  process.exit(1);
});
