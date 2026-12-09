import "server-only";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, sql } from "drizzle-orm";
import {
  addDays,
  amountMatches,
  daysBetween,
  dueDatesUntil,
  DUE_SOON_DAYS,
  formatDueDate,
  formatMoney,
  fromLocalInput,
  hasPriceChange,
  MATCH_EARLY_DAYS,
  merchantMatches,
  monthEnd,
  monthlyCostMinor,
  monthStart,
  priceChangeTitle,
  schemas as S,
  shiftDue,
  todayIn,
  yearlyCostMinor,
  type IsoDate,
  type MarkPaidInput,
  type Subscription,
  type SubscriptionInput,
  type SubscriptionPatch,
  type SubscriptionPayment,
  type SubscriptionQuery,
  type SubscriptionsOverview,
  type Transaction,
} from "@life/domain";
import { getDb, schema } from "@/db";
import { badRequest, notFound } from "@/lib/api";
import { getSettings } from "@/lib/settings";
import { storeLogo } from "@/lib/logos";
import { bankChip } from "@/lib/chip";
import { sendPush, type PushNote } from "@/lib/push";
import { createTransaction, moneyContext, rateToBase, toBaseMinor } from "@/lib/money";

/**
 * Subscriptions and bills. A payment (marked by hand, or matched from a bank SMS) moves the item
 * to its next due date. Matched transactions stop counting as day-to-day spending: the bill is
 * already set aside as a fixed bill in safe to spend.
 */

const s = schema.subscriptions;
const p = schema.subscriptionPayments;
type Row = typeof s.$inferSelect;
type PaymentRow = typeof p.$inferSelect;

const toApi = (r: Row, lastPaidOn: IsoDate | null): Subscription => ({
  id: r.id,
  name: r.name,
  kind: r.kind,
  amountMinor: r.amountMinor,
  currency: r.currency as Subscription["currency"],
  cycle: r.cycle,
  nextDueOn: r.nextDueOn,
  accountId: r.accountId,
  categoryId: r.categoryId,
  logoUrl: r.logoUrl,
  merchantMatch: r.merchantMatch,
  trialEndsOn: r.trialEndsOn,
  status: r.status,
  amountVaries: r.amountVaries,
  lastChargedMinor: r.lastChargedMinor,
  lastPaidOn,
});

const paymentToApi = (r: PaymentRow): SubscriptionPayment => ({
  id: r.id,
  subscriptionId: r.subscriptionId,
  transactionId: r.transactionId,
  amountMinor: r.amountMinor,
  currency: r.currency as SubscriptionPayment["currency"],
  paidOn: r.paidOn,
  dueOn: r.dueOn,
  matched: r.matched,
});

const dayOf = (d: IsoDate) => Number(d.slice(8, 10));

async function today(): Promise<IsoDate> {
  return todayIn((await getSettings()).timezone);
}

/** Latest payment day per subscription. */
async function lastPaidMap(ids?: string[]): Promise<Map<string, IsoDate>> {
  if (ids && !ids.length) return new Map();
  const db = await getDb();
  const rows = await db
    .select({ id: p.subscriptionId, last: sql<string>`max(${p.paidOn})::text` })
    .from(p)
    .where(ids ? inArray(p.subscriptionId, ids) : undefined)
    .groupBy(p.subscriptionId);
  return new Map(rows.map((r) => [r.id, r.last]));
}

async function withLastPaid(rows: Row[]): Promise<Subscription[]> {
  const last = await lastPaidMap(rows.map((r) => r.id));
  return rows.map((r) => toApi(r, last.get(r.id) ?? null));
}

async function getRow(id: string): Promise<Row> {
  const db = await getDb();
  const [row] = await db.select().from(s).where(eq(s.id, id));
  if (!row) throw notFound("Subscription");
  return row;
}

/** Account and category must exist (a clear message instead of a database error). */
async function checkRefs(accountId?: string | null, categoryId?: string | null) {
  const db = await getDb();
  if (accountId) {
    const [a] = await db.select({ id: schema.accounts.id }).from(schema.accounts).where(eq(schema.accounts.id, accountId));
    if (!a) throw badRequest("That account no longer exists");
  }
  if (categoryId) {
    const [c] = await db.select({ id: schema.categories.id }).from(schema.categories).where(eq(schema.categories.id, categoryId));
    if (!c) throw badRequest("That category no longer exists");
  }
}

// ---------- CRUD ----------
export async function listSubscriptions(query: SubscriptionQuery = {}): Promise<Subscription[]> {
  const q = S.subscriptionQuery.parse(query);
  const db = await getDb();
  const where = [q.status ? eq(s.status, q.status) : undefined, q.kind ? eq(s.kind, q.kind) : undefined].filter(Boolean);
  const rows = await db
    .select()
    .from(s)
    .where(where.length ? and(...where) : undefined)
    .orderBy(asc(s.nextDueOn), asc(s.name));
  return withLastPaid(rows);
}

export async function getSubscription(id: string): Promise<Subscription> {
  return (await withLastPaid([await getRow(id)]))[0]!;
}

export async function createSubscription(input: SubscriptionInput): Promise<Subscription> {
  const data = S.subscriptionInput.parse(input);
  await checkRefs(data.accountId, data.categoryId);
  const db = await getDb();
  const [row] = await db
    .insert(s)
    .values({
      name: data.name,
      kind: data.kind,
      amountMinor: data.amountMinor,
      currency: data.currency,
      cycle: data.cycle,
      nextDueOn: data.nextDueOn,
      anchorDay: dayOf(data.nextDueOn),
      accountId: data.accountId ?? null,
      categoryId: data.categoryId ?? null,
      merchantMatch: data.merchantMatch || null,
      trialEndsOn: data.trialEndsOn ?? null,
      amountVaries: data.amountVaries,
    })
    .returning();
  return toApi(row!, null);
}

export async function updateSubscription(id: string, patch: SubscriptionPatch): Promise<Subscription> {
  const data = S.subscriptionPatch.parse(patch);
  const current = await getRow(id);
  await checkRefs(data.accountId, data.categoryId);
  const values: Partial<typeof s.$inferInsert> = {};
  for (const key of ["name", "kind", "currency", "cycle", "accountId", "categoryId", "trialEndsOn", "amountVaries", "status"] as const) {
    if (data[key] !== undefined) (values as Record<string, unknown>)[key] = data[key];
  }
  if (data.merchantMatch !== undefined) values.merchantMatch = data.merchantMatch || null;
  if (data.nextDueOn !== undefined) {
    values.nextDueOn = data.nextDueOn;
    values.anchorDay = dayOf(data.nextDueOn);
  }
  // A new usual amount (e.g. "Update amount" after a price change) ends the price change.
  if (data.amountMinor !== undefined) {
    values.amountMinor = data.amountMinor;
    values.lastChargedMinor = null;
  }
  if (data.lastChargedMinor === null) values.lastChargedMinor = null;

  // Resuming a paused or cancelled item: move a due date that passed meanwhile to the next one ahead.
  if (data.status === "active" && current.status !== "active" && data.nextDueOn === undefined) {
    const d = await today();
    let next = current.nextDueOn;
    for (let i = 1; next < d && i < 400; i++) next = shiftDue(current.nextDueOn, current.cycle, i, current.anchorDay);
    values.nextDueOn = next;
  }
  if (!Object.keys(values).length) return getSubscription(id);
  const db = await getDb();
  const [row] = await db.update(s).set(values).where(eq(s.id, id)).returning();
  return (await withLastPaid([row!]))[0]!;
}

export async function deleteSubscription(id: string): Promise<void> {
  const db = await getDb();
  const deleted = await db.delete(s).where(eq(s.id, id)).returning({ id: s.id });
  if (!deleted.length) throw notFound("Subscription");
}

export async function setSubscriptionLogo(id: string, file: File): Promise<Subscription> {
  await getRow(id);
  const url = await storeLogo("subscriptions", id, file);
  const db = await getDb();
  const [row] = await db.update(s).set({ logoUrl: url }).where(eq(s.id, id)).returning();
  return (await withLastPaid([row!]))[0]!;
}

// ---------- Payments ----------
export async function listPayments(subscriptionId: string): Promise<SubscriptionPayment[]> {
  await getRow(subscriptionId);
  const db = await getDb();
  const rows = await db.select().from(p).where(eq(p.subscriptionId, subscriptionId)).orderBy(desc(p.paidOn), desc(p.createdAt)).limit(100);
  return rows.map(paymentToApi);
}

/**
 * Record a payment of the due date the item is on, and move it to the next one.
 * `chargedMinor` is in the item's currency: it updates the amount of bills that vary, and flags a
 * price change on everything else when it differs from the usual amount.
 */
async function recordPayment(
  sub: Row,
  pay: { amountMinor: number; currency: string; chargedMinor: number | null; paidOn: IsoDate; transactionId: string | null; matched: boolean },
): Promise<{ payment: SubscriptionPayment; priceChanged: boolean }> {
  const db = await getDb();
  const [row] = await db
    .insert(p)
    .values({ subscriptionId: sub.id, transactionId: pay.transactionId, amountMinor: pay.amountMinor, currency: pay.currency, paidOn: pay.paidOn, dueOn: sub.nextDueOn, matched: pay.matched })
    .returning();

  const values: Partial<typeof s.$inferInsert> = {
    nextDueOn: shiftDue(sub.nextDueOn, sub.cycle, 1, sub.anchorDay),
    // A payment means any free trial is over.
    trialEndsOn: null,
  };
  let priceChanged = false;
  if (pay.chargedMinor != null) {
    if (sub.amountVaries) {
      values.amountMinor = pay.chargedMinor; // the next estimate: "~540 EGP"
      values.lastChargedMinor = null;
    } else if (pay.chargedMinor !== sub.amountMinor) {
      values.lastChargedMinor = pay.chargedMinor;
      priceChanged = sub.lastChargedMinor !== pay.chargedMinor;
    } else {
      values.lastChargedMinor = null;
    }
  }
  await db.update(s).set(values).where(eq(s.id, sub.id));
  return { payment: paymentToApi(row!), priceChanged };
}

/** "Mark as paid": link a transaction, or add the expense, or just note the payment. */
export async function markPaid(id: string, input: MarkPaidInput = {}): Promise<SubscriptionPayment> {
  const data = S.markPaidInput.parse(input);
  const sub = await getRow(id);
  if (sub.status === "cancelled") throw badRequest("This item is cancelled. Resume it first.");
  const settings = await getSettings();
  const now = todayIn(settings.timezone);
  const paidOn = data.paidOn ?? now;
  if (paidOn > now) throw badRequest("The payment date cannot be in the future");
  const db = await getDb();

  let transactionId: string | null = null;
  let amountMinor = data.amountMinor ?? sub.amountMinor;
  let currency = sub.currency;
  if (data.transactionId) {
    const [tx] = await db.select().from(schema.transactions).where(eq(schema.transactions.id, data.transactionId));
    if (!tx) throw badRequest("That transaction no longer exists");
    const [linked] = await db.select({ id: p.id }).from(p).where(eq(p.transactionId, tx.id));
    if (linked) throw badRequest("That transaction is already linked to a payment");
    transactionId = tx.id;
    amountMinor = data.amountMinor ?? tx.amountMinor;
    currency = tx.currency;
  } else if (data.recordTransaction) {
    const accountId = data.accountId ?? sub.accountId;
    if (!accountId) throw badRequest("Pick the account it was paid from");
    const tx = await createTransaction({
      accountId,
      direction: "out",
      amountMinor,
      currency: sub.currency as Subscription["currency"],
      categoryId: sub.categoryId,
      merchant: sub.name,
      occurredAt: paidOn === now ? new Date().toISOString() : fromLocalInput(`${paidOn}T12:00`, settings.timezone),
    });
    transactionId = tx.id;
  }

  const charged = currency === sub.currency ? amountMinor : null;
  const { payment } = await recordPayment(sub, { amountMinor, currency, chargedMinor: charged, paidOn, transactionId, matched: false });
  return payment;
}

/** Undo the latest payment: the item goes back to the due date it covered. Its transaction stays in Money. */
export async function undoPayment(subscriptionId: string, paymentId: string): Promise<Subscription> {
  const sub = await getRow(subscriptionId);
  const db = await getDb();
  const [latest] = await db.select().from(p).where(eq(p.subscriptionId, subscriptionId)).orderBy(desc(p.createdAt)).limit(1);
  if (!latest || latest.id !== paymentId) throw badRequest("Only the latest payment can be undone");
  await db.delete(p).where(eq(p.id, paymentId));
  await db
    .update(s)
    .set({ nextDueOn: latest.dueOn ?? sub.nextDueOn, lastChargedMinor: null })
    .where(eq(s.id, subscriptionId));
  return getSubscription(subscriptionId);
}

// ---------- Bank SMS matching ----------
/**
 * A new bank SMS transaction: if it is an active item's merchant and amount (±10%), mark the item
 * paid. Charges can come up to 10 days early, or any time once due. A payment you already marked by
 * hand around that day gets this transaction linked instead (no second payment).
 * Returns the payment, or null when nothing matched.
 */
export async function matchTransaction(tx: Transaction): Promise<SubscriptionPayment | null> {
  if (tx.direction !== "out" || !tx.merchant) return null;
  const db = await getDb();
  const [already] = await db.select({ id: p.id }).from(p).where(eq(p.transactionId, tx.id));
  if (already) return null;

  const settings = await getSettings();
  const day = todayIn(settings.timezone, new Date(tx.occurredAt));
  const subs = await db
    .select()
    .from(s)
    .where(and(eq(s.status, "active"), isNotNull(s.merchantMatch)))
    .orderBy(asc(s.nextDueOn));

  for (const sub of subs) {
    if (!merchantMatches(sub.merchantMatch, tx.merchant)) continue;
    const sameCurrency = sub.currency === tx.currency;
    // In the item's currency; charges in another currency are compared in EGP.
    const charged = sameCurrency ? tx.amountMinor : Math.round(tx.baseAmountMinor / (await rateToBase(sub.currency, day)));
    if (!amountMatches(charged, sub.amountMinor, sub.amountVaries)) continue;

    // Marked paid by hand already: link this transaction to that payment.
    const [manual] = await db
      .select()
      .from(p)
      .where(and(eq(p.subscriptionId, sub.id), isNull(p.transactionId), gte(p.paidOn, addDays(day, -MATCH_EARLY_DAYS)), lte(p.paidOn, addDays(day, MATCH_EARLY_DAYS))))
      .orderBy(desc(p.paidOn))
      .limit(1);
    if (manual) {
      const [row] = await db.update(p).set({ transactionId: tx.id, matched: true }).where(eq(p.id, manual.id)).returning();
      await fillCategory(tx, sub);
      return paymentToApi(row!);
    }

    if (day < addDays(sub.nextDueOn, -MATCH_EARLY_DAYS)) continue; // too early for the next due date: already paid this cycle
    const { payment, priceChanged } = await recordPayment(sub, {
      amountMinor: tx.amountMinor,
      currency: tx.currency,
      chargedMinor: sameCurrency || sub.amountVaries ? charged : null,
      paidOn: day,
      transactionId: tx.id,
      matched: true,
    });
    await fillCategory(tx, sub);
    if (priceChanged) {
      const after = await getSubscription(sub.id);
      await sendPush("subscriptions", [{ title: priceChangeTitle(after), body: "Update the amount, or keep watching for another month.", url: `/subscription/${sub.id}` }]);
    }
    return payment;
  }
  return null;
}

/** The matched transaction takes the item's category when it has none. */
async function fillCategory(tx: Transaction, sub: Row) {
  if (tx.categoryId || !sub.categoryId) return;
  const db = await getDb();
  await db.update(schema.transactions).set({ categoryId: sub.categoryId }).where(eq(schema.transactions.id, tx.id));
}

/** Matching must never stop a bank SMS from being saved. */
export async function matchTransactionSafely(tx: Transaction): Promise<void> {
  try {
    await matchTransaction(tx);
  } catch (err) {
    console.error("Subscription match failed", err);
  }
}

// ---------- Totals, upcoming, calendar ----------
const shownAmount = (r: Row) => (hasPriceChange(r) ? r.lastChargedMinor! : r.amountMinor);

/** GET /subscriptions/upcoming: totals, the next `days` days, payments this month. */
export async function subscriptionsOverview(days = 30): Promise<SubscriptionsOverview> {
  const ctx = await moneyContext();
  const db = await getDb();
  const since = addDays(ctx.today, -90);
  const [rows, payments] = await Promise.all([
    db.select().from(s).orderBy(asc(s.nextDueOn)),
    db.select().from(p).where(gte(p.paidOn, since)).orderBy(desc(p.paidOn), desc(p.createdAt)),
  ]);
  const active = rows.filter((r) => r.status === "active");
  const base = (minor: number, currency: string) => toBaseMinor(minor, currency, ctx.today);

  let monthly = 0;
  let yearly = 0;
  for (const r of active) {
    monthly += await base(monthlyCostMinor(r.amountMinor, r.cycle), r.currency);
    yearly += await base(yearlyCostMinor(r.amountMinor, r.cycle), r.currency);
  }

  const until = addDays(ctx.today, days);
  const upcoming = active
    .flatMap((r) => dueDatesUntil(r, until).map((dueOn) => ({ subscriptionId: r.id, dueOn, amountMinor: shownAmount(r), currency: r.currency as Subscription["currency"] })))
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  let next30 = 0;
  for (const u of upcoming) next30 += await base(u.amountMinor, u.currency);

  const thisMonth = payments.filter((x) => x.paidOn >= ctx.month && x.paidOn <= monthEnd(ctx.month));
  let paid = 0;
  for (const x of thisMonth) paid += await base(x.amountMinor, x.currency);

  return {
    today: ctx.today,
    currency: ctx.baseCurrency as SubscriptionsOverview["currency"],
    activeCount: active.length,
    monthlyTotalMinor: monthly,
    yearlyTotalMinor: yearly,
    next30: { totalMinor: next30, count: upcoming.length },
    paidThisMonth: { totalMinor: paid, count: thisMonth.length, matchedCount: thisMonth.filter((x) => x.matched).length },
    upcoming,
    recentPayments: payments.map(paymentToApi),
  };
}

/** Month calendar: brass = due, nile = paid (due wins on a day with both). Names for each day's label. */
export async function subscriptionCalendar(monthInput: IsoDate): Promise<{ states: Record<IsoDate, "due" | "paid">; names: Record<IsoDate, string[]> }> {
  const month = monthStart(monthInput);
  const end = monthEnd(month);
  const db = await getDb();
  const [rows, payments] = await Promise.all([
    db.select().from(s).where(eq(s.status, "active")),
    db
      .select({ paidOn: p.paidOn, name: s.name })
      .from(p)
      .innerJoin(s, eq(s.id, p.subscriptionId))
      .where(and(gte(p.paidOn, month), lte(p.paidOn, end))),
  ]);
  const states: Record<IsoDate, "due" | "paid"> = {};
  const names: Record<IsoDate, string[]> = {};
  const add = (d: IsoDate, label: string) => (names[d] ??= []).push(label);
  for (const x of payments) {
    states[x.paidOn] = "paid";
    add(x.paidOn, `${x.name} paid`);
  }
  for (const r of rows) {
    for (const d of dueDatesUntil(r, end)) {
      if (d < month) continue;
      states[d] = "due";
      add(d, `${r.name} due`);
    }
  }
  return { states, names };
}

// ---------- Daily alerts (cron) ----------
/**
 * Push 3 days before each due date and before a free trial ends. Each is sent once
 * (due_alert_for / trial_alert_for remember the date it was sent for).
 */
export async function sendSubscriptionAlerts(): Promise<{ due: number; trials: number; sent: number }> {
  const ctx = await moneyContext();
  const db = await getDb();
  const [rows, accounts, banks] = await Promise.all([
    db.select().from(s).where(eq(s.status, "active")),
    db.select().from(schema.accounts),
    db.select().from(schema.banks),
  ]);
  const accountLabel = (id: string | null) => {
    const a = accounts.find((x) => x.id === id);
    if (!a) return null;
    const bank = banks.find((b) => b.id === a.bankId);
    return bank && a.last4 ? `${bankChip(bank.name, bank.smsSenders)} ••${a.last4}` : a.name;
  };

  const notes: PushNote[] = [];
  let due = 0;
  let trials = 0;
  for (const r of rows) {
    const amount = `${r.amountVaries ? "about " : ""}${formatMoney(shownAmount(r), r.currency)}`;
    if (r.trialEndsOn && r.trialEndsOn >= ctx.today) {
      if (daysBetween(ctx.today, r.trialEndsOn) <= DUE_SOON_DAYS && r.trialAlertFor !== r.trialEndsOn) {
        notes.push({ title: `${r.name} trial ends ${whenLabel(r.trialEndsOn, ctx.today)}`, body: `Cancel before then, or it costs ${amount} ${r.cycle}.`, url: `/subscription/${r.id}` });
        await db.update(s).set({ trialAlertFor: r.trialEndsOn }).where(eq(s.id, r.id));
        trials++;
      }
      continue; // the trial alert covers the first charge
    }
    const n = daysBetween(ctx.today, r.nextDueOn);
    if (n >= 0 && n <= DUE_SOON_DAYS && r.dueAlertFor !== r.nextDueOn) {
      const from = accountLabel(r.accountId);
      notes.push({ title: `${r.name} is due ${whenLabel(r.nextDueOn, ctx.today)}`, body: `${amount}${from ? ` from ${from}` : ""} on ${formatDueDate(r.nextDueOn, ctx.today)}.`, url: `/subscription/${r.id}` });
      await db.update(s).set({ dueAlertFor: r.nextDueOn }).where(eq(s.id, r.id));
      due++;
    }
  }
  const { sent } = await sendPush("subscriptions", notes);
  return { due, trials, sent };
}

/** "today", "tomorrow", "in 3 days" */
function whenLabel(d: IsoDate, today: IsoDate): string {
  const n = daysBetween(today, d);
  return n <= 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`;
}
