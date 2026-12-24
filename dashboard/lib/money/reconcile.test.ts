import { beforeAll, describe, expect, it } from "vitest";
import { freshDb } from "@/test/db";
import { schema } from "@/db";
import {
  checkReconcile,
  createAccount,
  createCategory,
  createTransaction,
  deleteTransaction,
  findDuplicates,
  listAccounts,
  listPossibleDuplicates,
  listSettleableExpenses,
  listTransactionHistory,
  moneySummary,
  recordReconcile,
  undoTransactionChange,
  updateTransaction,
} from "./index";

const at = (day: number, hour = 10) => new Date(Date.UTC(2026, 11, day, hour, 0)).toISOString();
const now = (minutesAgo = 0) => new Date(Date.now() - minutesAgo * 60_000).toISOString();

let cash: string, cib: string, savingsCash: string, salary: string;

beforeAll(async () => {
  const db = await freshDb();
  await db.insert(schema.settings).values({ id: 1 });
  cash = (await createAccount({ name: "Cash", kind: "cash", openingBalanceMinor: 100_000 })).id;
  cib = (await createAccount({ name: "CIB current", kind: "bank", last4: "4417", openingBalanceMinor: 1_000_000 })).id;
  savingsCash = (await createAccount({ name: "Home safe", kind: "cash", isSavings: true })).id;
  salary = (await createCategory({ name: "Salary", kind: "income" })).id;
});

const balance = async (id: string) => (await listAccounts()).find((a) => a.id === id)!.balanceMinor;

describe("cash check", () => {
  it("shows the gap and finds a withdrawal recorded twice (bank message and by hand)", async () => {
    const sms = await createTransaction({ accountId: cib, direction: "transfer", transferAccountId: cash, amountMinor: 150_000, merchant: "ATM", occurredAt: now(60) }, "sms");
    const manual = await createTransaction({ accountId: cash, direction: "in", amountMinor: 150_000, merchant: "Atm withdrawal", occurredAt: now(55) }, "manual", { by: "app" });
    expect(await balance(cash)).toBe(400_000); // 1,000 + the same 1,500 twice

    const check = await checkReconcile(cash, { countedMinor: 250_000 });
    expect(check).toMatchObject({ balanceMinor: 400_000, countedMinor: 250_000, differenceMinor: 150_000, currency: "EGP" });
    const dup = check.causes.find((c) => c.kind === "duplicate")!;
    expect(dup.exact).toBe(true);
    expect(new Set([dup.transaction.id, dup.other!.id])).toEqual(new Set([sms.id, manual.id]));
    expect(check.causes[0]!.kind).toBe("duplicate");

    // Delete the hand-entered one: the check now matches
    await deleteTransaction(manual.id, "app");
    expect((await checkReconcile(cash, { countedMinor: 250_000 })).differenceMinor).toBe(0);
  });

  it("records an adjustment that makes the balance what you counted, and is not income, spending or saved", async () => {
    const month = (await moneySummary()).month;
    const before = await moneySummary(month);
    const result = await recordReconcile(cash, { countedMinor: 246_000, note: "forgot a coffee" }, "dashboard");
    expect(result.balanceMinor).toBe(246_000);
    expect(result.transaction).toMatchObject({ direction: "out", amountMinor: 4_000, merchant: "Balance adjustment", isAdjustment: true, accountId: cash, countsAsSavings: false });
    expect(result.transaction!.note).toBe("forgot a coffee (Counted 2,460 EGP; the app showed 2,500 EGP)");
    expect(await balance(cash)).toBe(246_000);

    const after = await moneySummary(month);
    expect(after.spentMinor).toBe(before.spentMinor);
    expect(after.incomeMinor).toBe(before.incomeMinor);
    expect(after.savedMinor).toBe(before.savedMinor);

    // Not offered as an expense to settle, and history records it so it can be undone
    expect((await listSettleableExpenses()).map((x) => x.id)).not.toContain(result.transaction!.id);
    const [add] = await listTransactionHistory(result.transaction!.id);
    expect(add).toMatchObject({ action: "create", source: "dashboard", canUndo: true });
    expect(add!.after!.isAdjustment).toBe(true);
    await undoTransactionChange(add!.id, "dashboard");
    expect(await balance(cash)).toBe(250_000);
    // Restoring it brings the adjustment back as an adjustment
    const [del] = await listTransactionHistory(result.transaction!.id);
    await undoTransactionChange(del!.id, "dashboard");
    expect(await balance(cash)).toBe(246_000);
    expect((await moneySummary(month)).spentMinor).toBe(before.spentMinor);
  });

  it("adds money in when you have more than the app shows, and does nothing when it matches", async () => {
    const up = await recordReconcile(cash, { countedMinor: 250_000 }, "app");
    expect(up.transaction).toMatchObject({ direction: "in", amountMinor: 4_000, isAdjustment: true });
    expect(await balance(cash)).toBe(250_000);
    expect(await recordReconcile(cash, { countedMinor: 250_000 }, "app")).toEqual({ transaction: null, balanceMinor: 250_000 });
  });

  it("an adjustment on a savings account doesn't count as saved, and is never flagged as a duplicate", async () => {
    const month = (await moneySummary()).month;
    const saved = (await moneySummary(month)).savedMinor;
    await createTransaction({ accountId: savingsCash, direction: "in", amountMinor: 50_000, categoryId: salary, occurredAt: now(5) }, "manual");
    const savedWithIncome = (await moneySummary(month)).savedMinor;
    expect(savedWithIncome).toBe(saved + 50_000);
    // You have 1,000 in the safe, the app says 500: the adjustment is the same amount as that income, minutes later
    const adj = (await recordReconcile(savingsCash, { countedMinor: 100_000 }, "app")).transaction!;
    expect((await moneySummary(month)).savedMinor).toBe(savedWithIncome);
    expect((await listPossibleDuplicates()).some((p) => p.a.id === adj.id || p.b.id === adj.id)).toBe(false);
    expect(await findDuplicates({ accountId: savingsCash, direction: "in", amountMinor: 50_000 })).not.toContainEqual(expect.objectContaining({ id: adj.id }));
  });

  it("finds a delete that moved the balance by the gap, with Undo", async () => {
    const tx = await createTransaction({ accountId: cash, direction: "in", amountMinor: 7_700, merchant: "Refund", occurredAt: now(30) }, "manual", { by: "app" });
    await deleteTransaction(tx.id, "app");
    const check = await checkReconcile(cash, { countedMinor: (await balance(cash)) + 7_700 });
    const c = check.causes.find((x) => x.kind === "recent_change")!;
    expect(c.change).toMatchObject({ action: "delete", canUndo: true });
    expect(c.transaction).toMatchObject({ id: tx.id, merchant: "Refund" });
  });

  it("finds an edit that moved the balance by the gap (50 typed as 5)", async () => {
    const tx = await createTransaction({ accountId: cash, direction: "out", amountMinor: 5_000, merchant: "Kiosk", occurredAt: at(20) }, "manual", { by: "app" });
    await updateTransaction(tx.id, { amountMinor: 500 }, "app");
    const check = await checkReconcile(cash, { countedMinor: (await balance(cash)) - 4_500 });
    expect(check.causes[0]).toMatchObject({ kind: "recent_change", exact: true });
    expect(check.causes[0]!.transaction.id).toBe(tx.id);
    expect(check.causes[0]!.change!.action).toBe("update");
  });
});
