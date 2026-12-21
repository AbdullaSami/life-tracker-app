import { beforeAll, describe, expect, it, vi } from "vitest";
import { schema } from "@/db";
import { freshDb } from "@/test/db";
import { createAccount, createTransaction, getAccount, getTransaction, updateTransaction } from "./money";
import { collect, createCollection, updateCollection, createMilestone, deleteMilestone, listCollections, listMilestones, updateMilestone } from "./collections";
import { sharedView, shareProject, unshareProject } from "./share";
import { implausibleBalance } from "./sms/pipeline";
import { addAgentPlan, createAgentProject, createAgentTasks, agentContext } from "./agent";
import { createProject, createTask, deleteProject, getProject, listProjects, listTasks, projectForKey } from "./tasks";

vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date("2026-12-09T10:00:00Z"));

let cib: string, cash: string, project: string;

beforeAll(async () => {
  const db = await freshDb();
  await db.insert(schema.settings).values({ id: 1 });
  cib = (await createAccount({ name: "CIB", kind: "bank", openingBalanceMinor: 0 })).id;
  cash = (await createAccount({ name: "Cash", kind: "cash" })).id;
  project = (await createProject({ name: "Silver Screen site", area: "freelance", budgetMinor: 500_000, incomeMinor: 3_000_000 })).id;
});

describe("project money", () => {
  it("keeps the budget and the income of a project", async () => {
    const p = await getProject(project);
    expect(p).toMatchObject({ budgetMinor: 500_000, incomeMinor: 3_000_000, currency: "EGP", spentMinor: 0, collectedMinor: 0, plannedMinor: 0 });
  });

  it("counts expenses tagged to the project against its budget", async () => {
    await createTransaction({ accountId: cib, direction: "out", amountMinor: 120_000, merchant: "Stock photos", projectId: project });
    await createTransaction({ accountId: cib, direction: "out", amountMinor: 99_000, merchant: "Groceries" });
    expect((await getProject(project))!.spentMinor).toBe(120_000);
  });
});

describe("milestones and collections", () => {
  it("collects a payment into the account you choose", async () => {
    const ms = await createMilestone(project, { title: "Design approved", dueOn: "2026-12-20" });
    const pay = await createCollection(project, { milestoneId: ms.id, title: "First half", amountMinor: 1_500_000, dueOn: "2026-12-20", accountId: cib });
    expect(pay.collectedAt).toBeNull();

    // The money landed in cash instead of the planned bank account
    const { collection, transaction } = await collect(pay.id, { accountId: cash });
    expect(collection.transactionId).toBe(transaction!.id);
    expect(collection.accountId).toBe(cash);
    expect(transaction).toMatchObject({ accountId: cash, direction: "in", amountMinor: 1_500_000, projectId: project });
    expect((await getAccount(cash)).balanceMinor).toBe(1_500_000);

    const p = (await getProject(project))!;
    expect(p).toMatchObject({ plannedMinor: 1_500_000, collectedMinor: 1_500_000, milestoneCount: 1, milestonesDone: 1 });
    await expect(collect(pay.id, { accountId: cib })).rejects.toThrow(/already collected/);
  });

  it("marks the milestone done only once all its payments have landed", async () => {
    const other = (await createProject({ name: "Other site", area: "freelance" })).id;
    const ms = await createMilestone(other, { title: "Launch" });
    const a = await createCollection(other, { milestoneId: ms.id, title: "Deposit", amountMinor: 100_000, accountId: cib });
    const b = await createCollection(other, { milestoneId: ms.id, title: "Balance", amountMinor: 200_000, accountId: cib });
    await collect(a.id, { accountId: cib });
    expect((await listMilestones(other))[0]!.done).toBe(false);
    const sms = await createTransaction({ accountId: cib, direction: "in", amountMinor: 200_000, merchant: "Client" }, "sms");
    await updateTransaction(sms.id, { collectionId: b.id });
    const done = (await listMilestones(other))[0]!;
    expect(done.done).toBe(true);
    expect(done.completedAt).not.toBeNull();
    await deleteProject(other);
  });

  it("marks an incoming bank message as a payment, from the transaction", async () => {
    const pay = await createCollection(project, { title: "Second half", amountMinor: 1_500_000, accountId: cib });
    // What the bank SMS saved: income on the bank account, not tied to anything
    const sms = await createTransaction({ accountId: cib, direction: "in", amountMinor: 1_500_000, merchant: "SAMY ABDEL FATTAH" }, "sms");
    expect(sms.projectId).toBeNull();
    await updateTransaction(sms.id, { collectionId: pay.id });
    const open = await listCollections({ openOnly: true });
    expect(open.find((c) => c.id === pay.id)).toBeUndefined();
    const after = (await listCollections({ projectId: project })).find((c) => c.id === pay.id)!;
    expect(after).toMatchObject({ transactionId: sms.id, accountId: cib });
    expect((await getTransaction(sms.id)).projectId).toBe(project);
    expect((await getProject(project))!.collectedMinor).toBe(3_000_000);
  });

  it("only income can collect a payment, and it needs an account", async () => {
    const pay = await createCollection(project, { title: "Bonus", amountMinor: 50_000 });
    const out = await createTransaction({ accountId: cib, direction: "out", amountMinor: 50_000 });
    await expect(updateTransaction(out.id, { collectionId: pay.id })).rejects.toThrow(/coming in/);
    await expect(collect(pay.id)).rejects.toThrow(/Pick the account/);
  });

  it("edits a payment until it is collected, then only its labels", async () => {
    const pay = await createCollection(project, { title: "Draft", amountMinor: 10_000 });
    expect((await updateCollection(pay.id, { title: "Final", amountMinor: 20_000, dueOn: "2026-12-30", accountId: cib })).amountMinor).toBe(20_000);
    await collect(pay.id, { accountId: cib });
    expect((await updateCollection(pay.id, { title: "Final payment", dueOn: null })).title).toBe("Final payment");
    await expect(updateCollection(pay.id, { amountMinor: 1 })).rejects.toThrow(/collected/);
  });

  it("completes and removes milestones", async () => {
    const [ms] = await listMilestones(project);
    const done = await updateMilestone(ms!.id, { done: true });
    expect(done.completedAt).not.toBeNull();
    expect((await getProject(project))!.milestonesDone).toBe(1);
    await deleteMilestone(ms!.id);
    expect(await listMilestones(project)).toHaveLength(0);
    // The payment stays, without the milestone
    expect((await listCollections({ projectId: project })).every((c) => c.milestoneId === null)).toBe(true);
  });
});

describe("agent tasks", () => {
  it("creates daily tasks with a start, a deadline and a Call button", async () => {
    const r = await createAgentTasks({
      tasks: [
        { title: "Call Mr Hany about the invoice", startAt: "2026-12-10T08:00:00+02:00", dueAt: "2026-12-10T12:00:00+02:00", ctaPhone: "+20 100 123 4567", ctaLabel: "Call Hany", priority: "high" },
        { title: "Send the design", projectId: project, dueAt: "2026-12-11T17:00:00+02:00" },
      ],
    });
    expect(r.created).toHaveLength(2);
    expect(r.created[0]).toMatchObject({ source: "agent", ctaPhone: "+20 100 123 4567", ctaLabel: "Call Hany", startAt: "2026-12-10T06:00:00.000Z" });
  });

  it("skips what already exists, so a retry is safe", async () => {
    const again = await createAgentTasks({ tasks: [{ title: "Send the design", projectId: project, dueAt: "2026-12-11T17:00:00+02:00" }] });
    expect(again.created).toHaveLength(0);
    expect(again.skipped).toHaveLength(1);
  });

  it("rejects a phone number that is not one", async () => {
    await expect(createTask({ title: "x", ctaPhone: "call me" })).rejects.toThrow();
  });

  it("gives the agent today's picture, daily and project work apart", async () => {
    const ctx = await agentContext();
    expect(ctx.today).toBe("2026-12-09");
    expect(ctx.dailyTasks.map((t) => t.title)).toEqual(["Call Mr Hany about the invoice"]);
    expect(ctx.projectTasks.map((t) => t.title)).toEqual(["Send the design"]);
    expect(ctx.projects[0]).toMatchObject({ name: "Silver Screen site" });
    expect((await listProjects())[0]!.openTaskCount).toBe(1);
    expect(await listTasks({})).toHaveLength(2);
  });
});

describe("client link", () => {
  it("shows the client tasks and payments only, and stops when switched off", async () => {
    const p = (await createProject({ name: "Shared site", area: "freelance", budgetMinor: 100_000, incomeMinor: 900_000 })).id;
    await createTask({ title: "Draft homepage", projectId: p, notes: "private note", ctaPhone: "+201001234567" });
    await createCollection(p, { title: "Deposit", amountMinor: 300_000, accountId: cib });
    expect(await sharedView("not-a-token-at-all")).toBeNull();

    const shared = await shareProject(p);
    const view = (await sharedView(shared.shareToken!))!;
    expect(view.project.name).toBe("Shared site");
    expect(view.board.todo.map((t) => t.title)).toEqual(["Draft homepage"]);
    expect(view.payments).toMatchObject([{ title: "Deposit", amountMinor: 300_000, paid: false }]);
    const json = JSON.stringify(view);
    expect(json).not.toMatch(/private note|201001234567|100000|900000|accountId/);

    const next = await shareProject(p);
    expect(next.shareToken).not.toBe(shared.shareToken);
    expect(await sharedView(shared.shareToken!)).toBeNull();
    await unshareProject(p);
    expect(await sharedView(next.shareToken!)).toBeNull();
    await deleteProject(p);
  });
});

describe("api key view of a project", () => {
  it("never hands the client link to a key, and hides money from a task-planning key", async () => {
    const p = (await createProject({ name: "Keyed", area: "freelance", budgetMinor: 100_000, incomeMinor: 900_000 })).id;
    const shared = await shareProject(p);
    const full = (await getProject(p))!;
    expect(full.shareToken).toBe(shared.shareToken);
    const reader = projectForKey(full, ["read"]);
    expect(reader.shareToken).toBeNull();
    expect(reader.incomeMinor).toBe(900_000);
    const planner = projectForKey(full, ["tasks:write"]);
    expect(planner).toMatchObject({ shareToken: null, budgetMinor: null, incomeMinor: null });
    expect(JSON.stringify((await agentContext(["tasks:write"])).projects)).not.toContain(shared.shareToken!);
    await deleteProject(p);
  });

  it("sends a withdrawal with a far-off balance to review", () => {
    // balance 10,000.00, withdrawing 500.00: the bank should say about 9,500.00
    expect(implausibleBalance(1_000_000, 50_000, 950_000)).toBe(false);
    expect(implausibleBalance(1_000_000, 50_000, 940_000)).toBe(false); // missed small spends
    expect(implausibleBalance(1_000_000, 50_000, 9_999_999)).toBe(true);
    expect(implausibleBalance(1_000_000, 50_000, 300_000)).toBe(false); // real drift is allowed
    expect(implausibleBalance(1_000_000, 50_000, 3_000_000)).toBe(true);
    expect(implausibleBalance(1_000_000, 50_000, undefined)).toBe(false);
  });
});

describe("agent projects", () => {
  const plan = {
    name: "Agent Co site",
    area: "freelance" as const,
    budget: 5000,
    income: 30000.5,
    milestones: [
      { title: "Design", dueOn: "2026-12-20", payments: [{ title: "First half", amount: 15000, accountId: cib }] },
      { title: "Launch", payments: [{ title: "Second half", amount: 15000.5 }] },
    ],
    payments: [{ title: "Hosting refund", amount: 250 }],
  };

  it("creates a project with milestones and payments, amounts in pounds", async () => {
    const r = await createAgentProject(plan);
    expect(r.created).toBe(true);
    expect(r.project).toMatchObject({ name: "Agent Co site", budgetMinor: 500_000, incomeMinor: 3_000_050 });
    expect(r.milestones).toHaveLength(2);
    expect(r.payments.map((p) => p.amountMinor)).toEqual([1_500_000, 1_500_050, 25_000]);
    expect((await listMilestones(r.project.id)).map((m) => m.title).sort()).toEqual(["Design", "Launch"]);
  });

  it("adds nothing twice when the agent retries", async () => {
    const again = await createAgentProject(plan);
    expect(again.created).toBe(false);
    expect([...again.milestones, ...again.payments].every((x) => !x.created)).toBe(true);
    expect(await listCollections({ projectId: again.project.id })).toHaveLength(3);
  });

  it("adds to an existing project and rejects an unknown account", async () => {
    const p = (await listProjects()).find((x) => x.name === "Agent Co site")!;
    const r = await addAgentPlan(p.id, { milestones: [{ title: "Handover", payments: [{ title: "Retainer", amount: 100 }] }] });
    expect(r.payments[0]).toMatchObject({ created: true, amountMinor: 10_000 });
    await expect(addAgentPlan(p.id, { payments: [{ title: "X", amount: 1, accountId: "00000000-0000-4000-8000-000000000000" }] })).rejects.toThrow(/accountId/);
  });

  it("gives a projects key account names but no balances, and no money to a tasks-only key", async () => {
    const ctx = await agentContext(["projects:write"]);
    expect(ctx.accounts?.[0]).not.toHaveProperty("balanceMinor");
    expect(ctx.accounts?.length).toBeGreaterThan(0);
    expect((await agentContext(["tasks:write"])).accounts).toBeUndefined();
  });
});
