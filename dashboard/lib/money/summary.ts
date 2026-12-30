import "server-only";
import { and, eq, gte, lte, sql, type SQL } from "drizzle-orm";
import {
  addDays,
  addMonths,
  BUDGET_WARNING_SHARE,
  computeAllowance,
  monthEnd,
  monthStart,
  percent,
  spendableForMonth,
  type CategorySpend,
  type IsoDate,
  type MoneySummary,
  type SafeToSpend,
} from "@life/domain";
import { getDb, schema } from "@/db";
import { listCategories } from "./categories";
import { budgetsForMonth } from "./budgets";
import { moneyContext } from "./context";
import { toBaseMinor } from "./rates";
import { rowsOf } from "./accounts";
import { outsideLoanBase } from "./links";

const t = schema.transactions;
const localDate = (tz: string) => sql`(${t.occurredAt} at time zone ${tz})::date`;
const between = (tz: string, from: IsoDate, to: IsoDate) => sql`${localDate(tz)} between ${from}::date and ${to}::date`;

/**
 * Spending: money out. Excludes transfers (they are their own direction) and transactions matched to a
 * subscription payment (those are already counted as fixed bills). A manual expense in a fixed category
 * such as Bills & internet still counts as spent. A balance adjustment from a cash check only lines the
 * balance up, so it is never spent. Neither is paying back money you borrowed (I owe):
 * when only part of an expense paid back a loan, the rest is spent.
 */
const isVariable = sql`${t.direction} = 'out' and not ${t.isAdjustment} and (${t.debtId} is null or ${t.linkAmountMinor} is not null)
  and not exists (select 1 from ${schema.subscriptionPayments} sp where sp.transaction_id = ${t.id})`;
/**
 * The other people's shares of a bill you split (Owed to me), in the base currency at the expense's own rate: money
 * you lent them, not spending. A bill you forgave counts whole again.
 */
const othersShareBase = sql`(case when ${t.amountMinor} = 0 or exists (select 1 from ${schema.owedExpenses} oe where oe.expense_id = ${t.id} and oe.closed = 'forgiven') then 0
  else coalesce(round(${t.baseAmountMinor}::numeric * (select sum(ss.share_minor) from ${schema.expenseSplitShares} ss where ss.expense_id = ${t.id}) / ${t.amountMinor})::bigint, 0) end)`;
/**
 * What an expense spent: all of it, less the part that paid back a loan, and less the others' shares when you split
 * the bill (only your share is yours).
 */
const spentBase = sql`(${outsideLoanBase()} - ${othersShareBase})`;

async function sumBase(where: SQL): Promise<number> {
  const db = await getDb();
  const [r] = await db.select({ v: sql<string>`coalesce(sum(${t.baseAmountMinor}), 0)::bigint` }).from(t).where(where);
  return Number(r?.v ?? 0);
}

/** Fixed bills for a month, in base currency: every active monthly item, plus yearly items due (or paid) that month. */
export async function fixedBillsForMonth(month: IsoDate, today: IsoDate): Promise<{ totalMinor: number; count: number }> {
  const db = await getDb();
  const s = schema.subscriptions;
  const end = monthEnd(month);
  const subs = await db.select().from(s).where(eq(s.status, "active"));
  const paidYearly = new Set(
    (
      await db
        .select({ id: schema.subscriptionPayments.subscriptionId })
        .from(schema.subscriptionPayments)
        .where(and(gte(schema.subscriptionPayments.paidOn, month), lte(schema.subscriptionPayments.paidOn, end)))
    ).map((r) => r.id),
  );
  let total = 0;
  let count = 0;
  for (const sub of subs) {
    const due = sub.cycle === "monthly" || (sub.nextDueOn >= month && sub.nextDueOn <= end) || paidYearly.has(sub.id);
    if (!due) continue;
    total += await toBaseMinor(sub.amountMinor, sub.currency, today);
    count++;
  }
  return { totalMinor: total, count };
}

async function plannedSavingsMinor(today: IsoDate): Promise<number> {
  const db = await getDb();
  const goals = await db.select().from(schema.savingsGoals).where(eq(schema.savingsGoals.archived, false));
  let total = 0;
  for (const g of goals) total += await toBaseMinor(g.monthlyMinor, g.currency, today);
  return total;
}

/**
 * Incoming money counts as income only when you said so: it has an income category (Salary, Freelance),
 * or it is a payment of one of your projects. Other money in (a refund, a friend paying you back) is not income.
 * Money in a category that settles expenses ("Settling an account or an invoice") pays you back for something
 * you spent, so it is never income, linked to an expense or not. Neither is a balance adjustment from a cash check,
 * nor money you borrowed (I owe).
 */
const settlesExpenses = sql`exists (select 1 from ${schema.categories} c where c.id = ${t.categoryId} and c.settles_expenses)`;
const isIncome = sql`((${t.projectId} is not null or exists (select 1 from ${schema.categories} c where c.id = ${t.categoryId} and c.kind = 'income'))
  and not ${settlesExpenses} and not ${t.isAdjustment} and ${t.debtId} is null)`;

/**
 * Net saved: money that came into a savings account minus money that left one, for transactions that count as
 * savings. Income or a transfer into a savings account adds; an expense or a transfer out of one takes away.
 * A transfer between two savings accounts, or between two other accounts, changes nothing. Can be negative.
 * A savings account's opening balance counts once, in the month you set it (and a later change to it, in that
 * change's month), so spending it later shows as money that left your savings. A balance adjustment from a
 * cash check never counts, nor does money you borrowed or paid back on a loan (only the rest of it, when part of it
 * went to the loan).
 */
async function netSaved(where: SQL, month: IsoDate, end: IsoDate, ctx: Awaited<ReturnType<typeof moneyContext>>): Promise<number> {
  const db = await getDb();
  const src = sql`exists (select 1 from ${schema.accounts} a where a.id = ${t.accountId} and a.is_savings)`;
  const dst = sql`exists (select 1 from ${schema.accounts} a where a.id = ${t.transferAccountId} and a.is_savings)`;
  const intoSavings = sql`((${t.direction} = 'in' and ${src}) or (${t.direction} = 'transfer' and ${dst} and not ${src}))`;
  const outOfSavings = sql`((${t.direction} = 'out' and ${src}) or (${t.direction} = 'transfer' and ${src} and not ${dst}))`;
  // Money borrowed or paid back on a loan never counts; when only part of it went to the loan, the rest does
  const counted = outsideLoanBase();
  const o = schema.accountOpeningChanges;
  const a = schema.accounts;
  const [[moved], openings] = await Promise.all([
    db
      .select({
        v: sql<string>`coalesce(sum(case when ${intoSavings} then ${counted} when ${outOfSavings} then -${counted} else 0 end), 0)::bigint`,
      })
      .from(t)
      .where(and(where, eq(t.countsAsSavings, true), eq(t.isAdjustment, false))),
    db
      .select({ currency: a.currency, v: sql<string>`sum(${o.deltaMinor})::bigint` })
      .from(o)
      .innerJoin(a, eq(a.id, o.accountId))
      .where(and(eq(a.isSavings, true), sql`(${o.changedAt} at time zone ${ctx.timezone})::date between ${month}::date and ${end}::date`))
      .groupBy(a.currency),
  ]);
  let total = Number(moved?.v ?? 0);
  for (const r of openings) total += await toBaseMinor(Number(r.v), r.currency, ctx.today);
  return total;
}

/** Money for day-to-day spending this month: the month's total budget if set, else income − fixed bills − savings. */
async function spendable(month: IsoDate, ctx: Awaited<ReturnType<typeof moneyContext>>) {
  const [budgets, fixed, savings, actualIncome] = await Promise.all([
    budgetsForMonth(month),
    fixedBillsForMonth(month, ctx.today),
    plannedSavingsMinor(ctx.today),
    sumBase(and(eq(t.direction, "in"), isIncome, between(ctx.timezone, month, monthEnd(month)))!),
  ]);
  const total = budgets.find((b) => b.categoryId === null);
  // Expected income from Settings; until you set it, the income that actually came in this month.
  const incomeBasis = ctx.expectedIncomeMinor > 0 ? ctx.expectedIncomeMinor : actualIncome;
  return {
    spendableMinor: spendableForMonth({ expectedIncomeMinor: incomeBasis, fixedBillsMinor: fixed.totalMinor, savingsMinor: savings, spendingBudgetMinor: total?.amountMinor ?? null }),
    fixed,
    savingsMinor: savings,
    actualIncomeMinor: actualIncome,
    budgets,
  };
}

export async function moneySummary(monthInput?: IsoDate): Promise<MoneySummary> {
  const ctx = await moneyContext();
  const month = monthStart(monthInput ?? ctx.month);
  const end = monthEnd(month);
  const tz = ctx.timezone;
  const db = await getDb();
  const inMonth = between(tz, month, end);
  const prevFrom = addMonths(month, -3);
  const prevTo = addDays(month, -1);

  const [plan, categories, byCat, prevByCat, merchants, foreign, saved] = await Promise.all([
    spendable(month, ctx),
    listCategories({ includeArchived: true }),
    db.select({ categoryId: t.categoryId, v: sql<string>`sum(${spentBase})::bigint` }).from(t).where(and(inMonth, isVariable)).groupBy(t.categoryId),
    db.select({ categoryId: t.categoryId, v: sql<string>`sum(${spentBase})::bigint` }).from(t).where(and(between(tz, prevFrom, prevTo), isVariable)).groupBy(t.categoryId),
    db
      .select({ merchant: t.merchant, v: sql<string>`sum(${spentBase})::bigint`, n: sql<number>`count(*)::int` })
      .from(t)
      .where(and(inMonth, isVariable, sql`${t.merchant} is not null`))
      .groupBy(t.merchant)
      .orderBy(sql`sum(${spentBase}) desc`)
      .limit(5),
    db
      .select({ currency: t.currency, v: sql<string>`sum(${t.amountMinor})::bigint` })
      .from(t)
      .where(and(inMonth, eq(t.direction, "in"), isIncome, sql`${t.currency} <> ${ctx.baseCurrency}`))
      .groupBy(t.currency),
    netSaved(inMonth, month, end, ctx),
  ]);

  const spent = byCat.reduce((s, r) => s + Number(r.v), 0);
  const prev = new Map(prevByCat.map((r) => [r.categoryId, Number(r.v)]));
  const budgetByCat = new Map(plan.budgets.filter((b) => b.categoryId).map((b) => [b.categoryId, b.amountMinor]));
  const catById = new Map(categories.map((c) => [c.id, c]));

  const ids = new Set<string | null>([...byCat.map((r) => r.categoryId), ...budgetByCat.keys()]);
  const rows: CategorySpend[] = [...ids].map((id) => {
    const spentMinor = Number(byCat.find((r) => r.categoryId === id)?.v ?? 0);
    const budgetMinor = budgetByCat.get(id) ?? null;
    const cat = id ? catById.get(id) : undefined;
    return {
      categoryId: id,
      name: cat?.name ?? "Uncategorised",
      color: cat?.color ?? null,
      spentMinor,
      sharePercent: percent(spentMinor, spent),
      budgetMinor,
      budgetPercent: budgetMinor ? Math.round((spentMinor / budgetMinor) * 100) : null,
      averageMinor: Math.round((prev.get(id) ?? 0) / 3),
    };
  });
  rows.sort((a, b) => b.spentMinor - a.spentMinor || (b.budgetMinor ?? 0) - (a.budgetMinor ?? 0));

  return {
    month,
    currency: ctx.baseCurrency as MoneySummary["currency"],
    incomeMinor: plan.actualIncomeMinor,
    foreignIncome: foreign.map((f) => ({ currency: f.currency, amountMinor: Number(f.v) })),
    spentMinor: spent,
    spendableMinor: plan.spendableMinor,
    fixedBillsMinor: plan.fixed.totalMinor,
    fixedBillsCount: plan.fixed.count,
    savedMinor: saved,
    savingRatePercent: percent(saved, plan.actualIncomeMinor),
    byCategory: rows,
    topMerchants: merchants.map((m) => ({ merchant: m.merchant!, spentMinor: Number(m.v), count: m.n })),
    budgetAlerts: rows.filter((r) => (r.budgetPercent ?? 0) >= BUDGET_WARNING_SHARE).sort((a, b) => (b.budgetPercent ?? 0) - (a.budgetPercent ?? 0)),
  };
}

/** "Safe to spend today" and the month strip for the current month. */
export async function safeToSpend(): Promise<SafeToSpend> {
  const ctx = await moneyContext();
  const db = await getDb();
  const month = ctx.month;
  const [plan, perDay] = await Promise.all([
    spendable(month, ctx),
    db.execute(sql`
      select ${localDate(ctx.timezone)}::text as day, sum(${spentBase})::bigint as v
        from ${t}
       where ${between(ctx.timezone, month, monthEnd(month))} and ${isVariable}
       group by 1`),
  ]);
  const dailySpend = Object.fromEntries(rowsOf<{ day: string; v: string }>(perDay).map((r) => [r.day, Number(r.v)]));
  const a = computeAllowance({ today: ctx.today, spendableMinor: plan.spendableMinor, dailySpend });
  return {
    today: a.today,
    currency: ctx.baseCurrency as SafeToSpend["currency"],
    allowanceMinor: a.allowanceMinor,
    remainingMinor: a.remainingMinor,
    daysLeft: a.daysLeft,
    spendableMinor: a.spendableMinor,
    fixedBillsMinor: plan.fixed.totalMinor,
    savingsMinor: plan.savingsMinor,
    spentTodayMinor: a.spentTodayMinor,
    leftTodayMinor: a.leftTodayMinor,
    underDays: a.underDays,
    overDays: a.overDays,
    days: a.days,
  };
}

/** The pieces behind "spending money" for a month, for the budgets page. */
export async function spendingPlan(monthInput?: IsoDate) {
  const ctx = await moneyContext();
  const month = monthStart(monthInput ?? ctx.month);
  const plan = await spendable(month, ctx);
  return {
    month,
    expectedIncomeMinor: ctx.expectedIncomeMinor,
    actualIncomeMinor: plan.actualIncomeMinor,
    fixedBillsMinor: plan.fixed.totalMinor,
    savingsMinor: plan.savingsMinor,
    totalBudgetMinor: plan.budgets.find((b) => b.categoryId === null)?.amountMinor ?? null,
    spendableMinor: plan.spendableMinor,
  };
}
