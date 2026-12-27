import "server-only";
import { eq } from "drizzle-orm";
import { crossedBudget, formatMoney, monthStart, todayIn, type Transaction } from "@life/domain";
import { getDb, schema } from "@/db";
import { sendPush, type PushNote } from "@/lib/push";
import { getSettings } from "@/lib/settings";
import { moneySummary } from "./summary";

/**
 * After a spending transaction: push "Groceries budget at 80%" (or 100%) when this one crossed the line,
 * for its category budget and for the month's spending money. Never throws.
 */
export async function budgetAlertsFor(tx: Transaction): Promise<void> {
  try {
    if (tx.direction !== "out" || !tx.baseAmountMinor || tx.isAdjustment || tx.debtId) return;
    const db = await getDb();
    const [bill] = await db.select({ id: schema.subscriptionPayments.id }).from(schema.subscriptionPayments).where(eq(schema.subscriptionPayments.transactionId, tx.id)).limit(1);
    if (bill) return; // a bill: already set aside, not day-to-day spending
    if (tx.categoryId) {
      const [cat] = await db.select({ isFixed: schema.categories.isFixed }).from(schema.categories).where(eq(schema.categories.id, tx.categoryId));
      if (cat?.isFixed) return;
    }
    const { timezone } = await getSettings();
    const month = monthStart(todayIn(timezone, new Date(tx.occurredAt)));
    const s = await moneySummary(month);
    const m = (minor: number) => formatMoney(minor, s.currency, { decimals: "never" });
    const notes: PushNote[] = [];

    const row = tx.categoryId ? s.byCategory.find((c) => c.categoryId === tx.categoryId) : undefined;
    if (row?.budgetMinor) {
      const hit = crossedBudget(row.spentMinor - tx.baseAmountMinor, row.spentMinor, row.budgetMinor);
      if (hit) notes.push({ title: `${row.name} budget ${hit === 100 ? "used up" : "at 80%"}`, body: `${m(row.spentMinor)} of ${m(row.budgetMinor)} this month.`, url: "/money" });
    }
    if (s.spendableMinor > 0) {
      const hit = crossedBudget(s.spentMinor - tx.baseAmountMinor, s.spentMinor, s.spendableMinor);
      if (hit) notes.push({ title: hit === 100 ? "This month's spending money is used up" : "80% of this month's spending money used", body: `${m(s.spentMinor)} of ${m(s.spendableMinor)} spent.`, url: "/money" });
    }
    await sendPush("money", notes);
  } catch (err) {
    console.error("Budget alert failed", err);
  }
}
