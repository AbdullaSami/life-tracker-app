import { beforeAll, describe, expect, it } from "vitest";
import { schema } from "@/db";
import { freshDb } from "@/test/db";
import {
  closeOwed,
  createAccount,
  createCategory,
  createTransaction,
  getAccount,
  getOwed,
  linkOwedPayback,
  listOwed,
  moneySummary,
  recordOwedPayback,
  removeOwed,
  setOwed,
  setSplit,
  unlinkOwedPayback,
} from "./index";

const at = (day: number) => new Date(Date.UTC(2026, 11, day, 10)).toISOString(); // December 2026

let cash: string, eating: string;

beforeAll(async () => {
  const db = await freshDb();
  await db.insert(schema.settings).values({ id: 1 });
  cash = (await createAccount({ name: "Cash", kind: "cash" })).id;
  eating = (await createCategory({ name: "Eating out" })).id;
  await createCategory({ name: "Settling an account or an invoice", kind: "income", settlesExpenses: true });
});

const bill = (amountMinor: number, day: number, merchant: string) => createTransaction({ accountId: cash, direction: "out", amountMinor, categoryId: eating, merchant, occurredAt: at(day) });

describe("splitting a bill", () => {
  it("splits a bill: each person's share is owed to you, yours is what is left", async () => {
    const dinner = await bill(120_000, 20, "Dinner");
    const item = await setSplit(dinner.id, {
      people: [
        { name: "Omar", shareMinor: 30_000 },
        { name: "Ahmed", shareMinor: 30_000 },
        { name: "Islam", shareMinor: 30_000 },
      ],
    });
    expect(item).toMatchObject({ owedBy: "Omar, Ahmed, Islam", owedMinor: 90_000, remainingMinor: 90_000, status: "open", myShareMinor: 30_000 });
    expect(item.shares!.map((s) => [s.name, s.shareMinor, s.status])).toEqual([
      ["Omar", 30_000, "open"],
      ["Ahmed", 30_000, "open"],
      ["Islam", 30_000, "open"],
    ]);
    expect((await listOwed()).open.map((i) => i.expense.id)).toContain(dinner.id);
  });

  it("records what each person gave back against their own share", async () => {
    const pizza = await bill(60_000, 21, "Pizza");
    const split = await setSplit(pizza.id, { people: [{ name: "Mona", shareMinor: 20_000 }, { name: "Sara", shareMinor: 20_000 }] });
    const [mona, sara] = split.shares!;
    const before = (await getAccount(cash)).balanceMinor;

    const after = await recordOwedPayback(pizza.id, { amountMinor: 20_000, accountId: cash, shareId: mona!.id });
    expect((await getAccount(cash)).balanceMinor).toBe(before + 20_000);
    expect(after.paybacks.at(-1)).toMatchObject({ merchant: "Mona", shareId: mona!.id });
    expect(after.shares!.find((s) => s.id === mona!.id)).toMatchObject({ status: "paid", remainingMinor: 0, paidBackMinor: 20_000 });
    expect(after.shares!.find((s) => s.id === sara!.id)).toMatchObject({ status: "open", remainingMinor: 20_000 });
    expect(after).toMatchObject({ status: "open", remainingMinor: 20_000 });

    // Money already recorded can pay back a person's share too, and be unlinked again
    const instapay = await createTransaction({ accountId: cash, direction: "in", amountMinor: 25_000, merchant: "InstaPay", occurredAt: at(22) });
    const linked = await linkOwedPayback(pizza.id, { transactionId: instapay.id, amountMinor: 20_000, shareId: sara!.id });
    expect(linked.status).toBe("paid");
    expect(linked.shares!.every((s) => s.status === "paid")).toBe(true);
    const unlinked = await unlinkOwedPayback(pizza.id, instapay.id);
    expect(unlinked.shares!.find((s) => s.id === sara!.id)).toMatchObject({ status: "open", paidBackMinor: 0 });

    await expect(recordOwedPayback(pizza.id, { amountMinor: 100, accountId: cash, shareId: crypto.randomUUID() })).rejects.toThrow(/isn't in this bill's split/);
  });

  it("keeps what came back when you change the split, and drops the link for people taken out", async () => {
    const lunch = await bill(90_000, 23, "Lunch");
    const first = await setSplit(lunch.id, { people: [{ name: "Ali", shareMinor: 30_000 }, { name: "Nour", shareMinor: 30_000 }] });
    const [ali, nour] = first.shares!;
    await recordOwedPayback(lunch.id, { amountMinor: 10_000, accountId: cash, shareId: ali!.id });
    await recordOwedPayback(lunch.id, { amountMinor: 5_000, accountId: cash, shareId: nour!.id });

    const changed = await setSplit(lunch.id, { people: [{ id: ali!.id, name: "Ali", shareMinor: 40_000 }, { name: "Hana", shareMinor: 20_000 }] });
    expect(changed).toMatchObject({ owedBy: "Ali, Hana", owedMinor: 60_000, myShareMinor: 30_000 });
    expect(changed.shares!.map((s) => [s.name, s.paidBackMinor])).toEqual([
      ["Ali", 10_000],
      ["Hana", 0],
    ]);
    // Nour's money still pays back the bill, just not tied to anyone now
    expect(changed.paidBackMinor).toBe(15_000);
    expect(changed.paybacks.find((p) => p.merchant === "Nour")?.shareId).toBeNull();

    // One person again: the split goes, the money stays
    const single = await setOwed(lunch.id, { owedBy: "Ali", amountMinor: 40_000 });
    expect(single.shares).toEqual([]);
    expect(single.myShareMinor).toBeNull();
    expect(single.paidBackMinor).toBe(15_000);
  });

  it("refuses shares that add up to more than the bill", async () => {
    const coffee = await bill(10_000, 24, "Coffee");
    await expect(setSplit(coffee.id, { people: [{ name: "Omar", shareMinor: 6_000 }, { name: "Ali", shareMinor: 6_000 }] })).rejects.toThrow(/more than the expense/);
    await expect(setSplit(coffee.id, { people: [] })).rejects.toThrow();
  });

  it("counts only your share as spent, and the whole bill again once forgiven or not split", async () => {
    const before = (await moneySummary("2026-12-01")).spentMinor;
    const kebab = await bill(40_000, 25, "Kebab");
    expect((await moneySummary("2026-12-01")).spentMinor).toBe(before + 40_000);

    await setSplit(kebab.id, { people: [{ name: "Omar", shareMinor: 10_000 }, { name: "Ali", shareMinor: 10_000 }, { name: "Islam", shareMinor: 10_000 }] });
    const m = await moneySummary("2026-12-01");
    expect(m.spentMinor).toBe(before + 10_000);

    await closeOwed(kebab.id, { closed: "forgiven" });
    expect((await moneySummary("2026-12-01")).spentMinor).toBe(before + 40_000);
    await closeOwed(kebab.id, { closed: null });
    expect((await moneySummary("2026-12-01")).spentMinor).toBe(before + 10_000);

    await removeOwed(kebab.id);
    expect((await moneySummary("2026-12-01")).spentMinor).toBe(before + 40_000);
    expect((await getOwed(kebab.id)).shares).toEqual([]);
  });
});
