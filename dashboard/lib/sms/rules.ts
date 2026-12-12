import "server-only";
import { asc, eq } from "drizzle-orm";
import { testRule, type RuleTest } from "@life/sms-parser";
import { formatMoney, schemas as S, type List, type ParserRule, type ParserRuleAction, type ParserRuleInput, type ParserRulePatch } from "@life/domain";
import { getDb, schema } from "@/db";
import { badRequest, notFound } from "@/lib/api";
import { guessCategory, listAccounts, listCategories } from "@/lib/money";
import { resolveAccount } from "./pipeline";

const r = schema.parserRules;
type Row = typeof r.$inferSelect;

const toApi = (row: Row): ParserRule => ({
  id: row.id,
  bankId: row.bankId,
  name: row.name,
  pattern: row.pattern,
  action: row.action,
  priority: row.priority,
  enabled: row.enabled,
  sample: row.sample,
  matchCount: row.matchCount,
});

function assertCompiles(pattern: string) {
  const t = testRule(pattern, "");
  if (!t.ok) throw badRequest(`The pattern is not a valid regular expression: ${t.error}`);
}

export async function listRules(): Promise<List<ParserRule>> {
  const db = await getDb();
  const rows = await db.select().from(r).orderBy(asc(r.bankId), asc(r.priority), asc(r.createdAt));
  return { items: rows.map(toApi), nextCursor: null };
}

export async function createRule(input: ParserRuleInput): Promise<ParserRule> {
  const data = S.parserRuleInput.parse(input);
  assertCompiles(data.pattern);
  const db = await getDb();
  const [row] = await db.insert(r).values({ ...data, sample: data.sample ?? null }).returning();
  return toApi(row!);
}

export async function updateRule(id: string, patch: ParserRulePatch): Promise<ParserRule> {
  const data = S.parserRulePatch.parse(patch);
  if (data.pattern) assertCompiles(data.pattern);
  const db = await getDb();
  const [row] = Object.keys(data).length ? await db.update(r).set(data).where(eq(r.id, id)).returning() : await db.select().from(r).where(eq(r.id, id));
  if (!row) throw notFound("Rule");
  return toApi(row);
}

export async function deleteRule(id: string): Promise<void> {
  const db = await getDb();
  const deleted = await db.delete(r).where(eq(r.id, id)).returning({ id: r.id });
  if (!deleted.length) throw notFound("Rule");
}

export interface RulePreview extends RuleTest {
  /** "4417 → CIB ••4417 (EGP)" */
  accountLabel?: string;
  categoryName?: string;
  /** "Match: would save −1,250 EGP, Shopping" / "Match: dropped, never stored" */
  summary: string;
}

/** What a rule would do with a sample SMS: groups, account, category. */
export async function previewRule(input: { pattern: string; sample: string; bankId?: string; action: ParserRuleAction }): Promise<RulePreview> {
  const test = testRule(input.pattern, input.sample);
  if (!test.ok) return { ...test, summary: `Pattern error: ${test.error}` };
  if (!test.matched) return { ...test, summary: "No match: the message would go to the review inbox" };
  if (input.action === "ignore") return { ...test, summary: "Match: dropped, the text is never stored" };

  const f = test.fields;
  const [accounts, categories] = await Promise.all([listAccounts(), listCategories()]);
  const account = input.bankId ? resolveAccount(accounts, input.bankId, f.last4, f.currency) : undefined;
  const categoryId = input.action === "out" || input.action === "in" ? await guessCategory(f.merchant, input.action) : undefined;
  const categoryName = categories.find((c) => c.id === categoryId)?.name;
  const accountLabel = account ? `${f.last4 ? `${f.last4} → ` : ""}${account.name}${account.last4 ? ` ••${account.last4}` : ""} (${account.currency})` : undefined;

  let summary: string;
  if (!f.amountMinor) summary = "Match, but no amount: it would go to the review inbox";
  else if (!account) summary = `Match, but no account${f.last4 ? ` ending ${f.last4}` : ""}: it would go to the review inbox`;
  else if (input.action === "withdrawal") summary = `Match: would move ${formatMoney(f.amountMinor, f.currency ?? account.currency)} to your Cash account${f.balanceMinor ? ` and set the balance to ${formatMoney(f.balanceMinor, f.currency ?? account.currency)}` : ""}`;
  else if (input.action === "transfer") summary = "Match: transfers wait in the review inbox for the target account";
  else summary = `Match: would save ${[formatMoney(f.amountMinor, f.currency ?? account.currency, { direction: input.action as "out" | "in" }), categoryName].filter(Boolean).join(", ")}`;
  return { ...test, accountLabel, categoryName, summary };
}
