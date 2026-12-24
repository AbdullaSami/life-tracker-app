import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { schema, getDb } from "@/db";
import { freshDb } from "@/test/db";
import {
  createAccount,
  createCategory,
  createTransaction,
  deleteTransaction,
  dismissDuplicatePair,
  findDuplicates,
  getTransaction,
  listAccounts,
  listDeletedTransactions,
  listPossibleDuplicates,
  listTransactionHistory,
  patchTransactionRow,
  undoTransactionChange,
  updateTransaction,
} from "./index";

const at = (day: number, hour = 10, minute = 0) => new Date(Date.UTC(2026, 11, day, hour, minute)).toISOString(); // December 2026

let cash: string, savings: string, cib: string, food: string, settling: string;

beforeAll(async () => {
  const db = await freshDb();
  await db.insert(schema.settings).values({ id: 1 });
  cash = (await createAccount({ name: "Cash", kind: "cash", openingBalanceMinor: 70_700 })).id;
  savings = (await createAccount({ name: "Savings account", kind: "bank", last4: "0921" })).id;
  cib = (await createAccount({ name: "CIB current", kind: "bank", last4: "4417" })).id;
  food = (await createCategory({ name: "Food" })).id;
  settling = (await createCategory({ name: "Settling an account or an invoice", kind: "income", settlesExpenses: true })).id;
});

const balance = async (id: string) => (await listAccounts()).find((a) => a.id === id)!.balanceMinor;

describe("edit history", () => {
  it("records an add with who made it", async () => {
    const tx = await createTransaction({ accountId: cib, direction: "out", amountMinor: 6_500, categoryId: food, merchant: "Koshary", occurredAt: at(1) }, "manual", { by: "dashboard" });
    const [add] = await listTransactionHistory(tx.id);
    expect(add).toMatchObject({ action: "create", source: "dashboard", before: null, canUndo: true, undoOf: null, undoneAt: null });
    expect(add!.after).toMatchObject({ amountMinor: 6_500, merchant: "Koshary", accountId: cib });
  });

  it("knows bank messages, Shortcuts and automatic adds without being told", async () => {
    const sms = await createTransaction({ accountId: cib, direction: "out", amountMinor: 100, occurredAt: at(1) }, "sms");
    const shortcut = await createTransaction({ accountId: cash, direction: "out", amountMinor: 100, occurredAt: at(1) }, "shortcut");
    const auto = await createTransaction({ accountId: cash, direction: "out", amountMinor: 100, occurredAt: at(1) });
    expect((await listTransactionHistory(sms.id))[0]!.source).toBe("sms");
    expect((await listTransactionHistory(shortcut.id))[0]!.source).toBe("shortcut");
    expect((await listTransactionHistory(auto.id))[0]!.source).toBe("system");
  });

  it("records an edit with the row before and after, and skips an edit that changed nothing", async () => {
    const tx = await createTransaction({ accountId: cib, direction: "out", amountMinor: 20_000, occurredAt: at(2) }, "manual", { by: "app" });
    await updateTransaction(tx.id, { amountMinor: 25_000, note: "with tip" }, "app");
    await updateTransaction(tx.id, { note: "with tip" }, "app"); // no change
    const history = await listTransactionHistory(tx.id);
    expect(history.map((c) => c.action)).toEqual(["update", "create"]);
    expect(history[0]!.before).toMatchObject({ amountMinor: 20_000, note: null });
    expect(history[0]!.after).toMatchObject({ amountMinor: 25_000, note: "with tip" });
    // Only the newest change matches the transaction as it is now
    expect(history.map((c) => c.canUndo)).toEqual([true, false]);
  });

  it("undoes an edit, then the one before it, and each undo is in the history", async () => {
    const tx = await createTransaction({ accountId: cash, direction: "out", amountMinor: 5_000, merchant: "Taxi", occurredAt: at(3) }, "manual", { by: "app" });
    await updateTransaction(tx.id, { amountMinor: 7_000 }, "dashboard");
    await updateTransaction(tx.id, { merchant: "Uber" }, "connector");
    const [rename, edit] = await listTransactionHistory(tx.id);

    // The older edit can't be undone while a newer one sits on top of it
    await expect(undoTransactionChange(edit!.id, "dashboard")).rejects.toThrow(/newer change/);

    const r1 = await undoTransactionChange(rename!.id, "app");
    expect(r1.transaction).toMatchObject({ merchant: "Taxi", amountMinor: 7_000 });
    expect(r1.change).toMatchObject({ action: "update", source: "app", undoOf: rename!.id });
    await expect(undoTransactionChange(rename!.id, "app")).rejects.toThrow(/already undone/);

    const r2 = await undoTransactionChange(edit!.id, "dashboard");
    expect(r2.transaction).toMatchObject({ merchant: "Taxi", amountMinor: 5_000 });
    const history = await listTransactionHistory(tx.id);
    expect(history.map((c) => [c.action, c.source, !!c.undoOf, !!c.undoneAt])).toEqual([
      ["update", "dashboard", true, false],
      ["update", "app", true, false],
      ["update", "connector", false, true],
      ["update", "dashboard", false, true],
      ["create", "app", false, false],
    ]);
  });

  it("deletes and restores a transaction with its id, balance and links", async () => {
    const dinner = await createTransaction({ accountId: cib, direction: "out", amountMinor: 120_000, categoryId: food, merchant: "Dinner with Omar", occurredAt: at(4) });
    const payback = await createTransaction({ accountId: cib, direction: "in", amountMinor: 50_000, categoryId: settling, settlesTransactionId: dinner.id, occurredAt: at(5) });
    const db = await getDb();
    const [sms] = await db
      .insert(schema.smsMessages)
      .values({ sender: "CIB", body: "x", receivedAt: new Date(at(4)), dedupeHash: "restore-test", status: "parsed", transactionId: dinner.id })
      .returning();
    const before = await balance(cib);

    await deleteTransaction(dinner.id, "connector");
    expect(await balance(cib)).toBe(before + 120_000);
    // The income let go of it, and that is in the income's history too
    expect((await getTransaction(payback.id)).settlesTransactionId).toBeNull();
    expect((await listTransactionHistory(payback.id))[0]).toMatchObject({ action: "update", source: "system" });

    const deleted = await listDeletedTransactions();
    const del = deleted.find((c) => c.transactionId === dinner.id)!;
    expect(del).toMatchObject({ action: "delete", source: "connector", after: null, canUndo: true });
    expect(del.before).toMatchObject({ merchant: "Dinner with Omar", amountMinor: 120_000 });

    const restored = await undoTransactionChange(del.id, "app");
    expect(restored.transaction).toMatchObject({ id: dinner.id, merchant: "Dinner with Omar", amountMinor: 120_000, categoryId: food });
    expect(restored.change).toMatchObject({ action: "restore", source: "app", undoOf: del.id });
    expect(await balance(cib)).toBe(before);
    expect((await getTransaction(payback.id)).settlesTransactionId).toBe(dinner.id);
    expect((await getTransaction(dinner.id)).paidBackMinor).toBe(50_000);
    const [msg] = await db.select().from(schema.smsMessages).where(eq(schema.smsMessages.id, sms!.id));
    expect(msg!.transactionId).toBe(dinner.id);
    expect((await listDeletedTransactions()).some((c) => c.transactionId === dinner.id)).toBe(false);
    expect((await listTransactionHistory(dinner.id)).map((c) => c.action)).toEqual(["restore", "delete", "create"]);
  });

  it("undoing an add deletes it, and that delete can be undone in turn", async () => {
    const tx = await createTransaction({ accountId: cash, direction: "in", amountMinor: 150_000, merchant: "Atm withdrawal", occurredAt: at(6) }, "manual", { by: "app" });
    const [add] = await listTransactionHistory(tx.id);
    const r = await undoTransactionChange(add!.id, "dashboard");
    expect(r.transaction).toBeNull();
    expect(r.change).toMatchObject({ action: "delete", undoOf: add!.id, canUndo: true });
    await expect(getTransaction(tx.id)).rejects.toThrow();
    const back = await undoTransactionChange(r.change.id, "dashboard");
    expect(back.transaction).toMatchObject({ id: tx.id, amountMinor: 150_000 });
  });

  it("records automatic changes made outside the editor", async () => {
    const tx = await createTransaction({ accountId: cib, direction: "out", amountMinor: 9_900, merchant: "Netflix", occurredAt: at(7) }, "sms");
    await patchTransactionRow(tx.id, { categoryId: food }, "system");
    const [fill] = await listTransactionHistory(tx.id);
    expect(fill).toMatchObject({ action: "update", source: "system", canUndo: true });
    expect(fill!.after).toMatchObject({ categoryId: food });
  });

  it("refuses to bring back a transaction whose account is gone", async () => {
    const wallet = (await createAccount({ name: "Wallet", kind: "wallet" })).id;
    const tx = await createTransaction({ accountId: wallet, direction: "out", amountMinor: 1_000, occurredAt: at(8) });
    await deleteTransaction(tx.id, "dashboard");
    const db = await getDb();
    await db.delete(schema.accounts).where(eq(schema.accounts.id, wallet));
    const del = (await listTransactionHistory(tx.id))[0]!;
    await expect(undoTransactionChange(del.id, "dashboard")).rejects.toThrow(/account/);
  });
});

describe("likely duplicates", () => {
  // 12 Dec: the bank message made the ATM withdrawal a transfer Savings -> Cash, then the same cash was entered by hand as income.
  it("warns about the ATM case before saving, across income and transfer", async () => {
    const transfer = await createTransaction(
      { accountId: savings, direction: "transfer", transferAccountId: cash, amountMinor: 150_000, note: "Cash withdrawal", occurredAt: at(12, 8, 54) },
      "sms",
    );
    const hits = await findDuplicates({ accountId: cash, direction: "in", amountMinor: 150_000, occurredAt: at(12, 9, 35) });
    expect(hits.map((t) => t.id)).toEqual([transfer.id]);

    // Different amount, another account, or two days later: no warning
    expect(await findDuplicates({ accountId: cash, direction: "in", amountMinor: 150_100, occurredAt: at(12, 9, 35) })).toEqual([]);
    expect(await findDuplicates({ accountId: cib, direction: "in", amountMinor: 150_000, occurredAt: at(12, 9, 35) })).toEqual([]);
    expect(await findDuplicates({ accountId: cash, direction: "in", amountMinor: 150_000, occurredAt: at(14, 9, 35) })).toEqual([]);
    // Editing the transfer itself doesn't match itself
    expect(await findDuplicates({ accountId: savings, direction: "transfer", transferAccountId: cash, amountMinor: 150_000, occurredAt: at(12, 8, 54), excludeId: transfer.id })).toEqual([]);
  });

  it("flags saved pairs until you say they're fine, or saved anyway after the warning", async () => {
    const atm = async () => (await listPossibleDuplicates({ days: 3650 })).filter((p) => p.a.amountMinor === 150_000);
    expect(await atm()).toEqual([]); // only the transfer is saved so far

    const [t] = (await findDuplicates({ accountId: cash, direction: "in", amountMinor: 150_000, occurredAt: at(12, 9, 35) }));
    const income = await createTransaction({ accountId: cash, direction: "in", amountMinor: 150_000, merchant: "Atm withdrawal", occurredAt: at(12, 9, 35) }, "manual", { by: "app" });
    expect((await atm()).map((p) => [p.a.id, p.b.id])).toEqual([[income.id, t!.id]]);

    await dismissDuplicatePair({ a: t!.id, b: income.id });
    expect(await atm()).toEqual([]);
    // Editing it later doesn't warn about a pair you already said is fine
    expect(await findDuplicates({ accountId: cash, direction: "in", amountMinor: 150_000, occurredAt: at(12, 9, 35), excludeId: income.id })).toEqual([]);
  });

  it("'save anyway' marks the pair fine", async () => {
    const a = await createTransaction({ accountId: cib, direction: "out", amountMinor: 33_300, merchant: "Gift", occurredAt: at(20) });
    const b = await createTransaction({ accountId: cib, direction: "out", amountMinor: 33_300, merchant: "Gift", occurredAt: at(20, 12), notDuplicateOf: [a.id] }, "manual", { by: "dashboard" });
    expect((await listPossibleDuplicates({ days: 3650 })).some((p) => [p.a.id, p.b.id].includes(b.id))).toBe(false);
  });

  it("doesn't flag two separate bank messages (the bank sent two, so there were two payments)", async () => {
    const db = await getDb();
    const [m1, m2] = await db
      .insert(schema.smsMessages)
      .values([
        { sender: "CIB", body: "a", receivedAt: new Date(at(21)), dedupeHash: "two-1", status: "parsed" },
        { sender: "CIB", body: "b", receivedAt: new Date(at(21, 11)), dedupeHash: "two-2", status: "parsed" },
      ])
      .returning();
    await createTransaction({ accountId: cib, direction: "out", amountMinor: 4_400, occurredAt: at(21) }, "sms", { smsMessageId: m1!.id });
    await createTransaction({ accountId: cib, direction: "out", amountMinor: 4_400, occurredAt: at(21, 11) }, "sms", { smsMessageId: m2!.id });
    expect((await listPossibleDuplicates({ days: 3650 })).some((p) => p.a.amountMinor === 4_400)).toBe(false);
  });
});
