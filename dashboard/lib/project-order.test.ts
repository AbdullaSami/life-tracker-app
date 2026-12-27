import { beforeAll, describe, expect, it, vi } from "vitest";
import { schema } from "@/db";
import { freshDb } from "@/test/db";
import { createAccount } from "./money";
import { collect, createCollection, createMilestone, listCollections, listMilestones, updateMilestone } from "./collections";
import { reorderProject } from "./project-order";
import { sharedView, shareProject } from "./share";
import { createProject, createTask, listTasks, setTaskDone, updateTask } from "./tasks";

vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date("2026-12-27T10:00:00Z"));

let cib: string, project: string, other: string;

beforeAll(async () => {
  const db = await freshDb();
  await db.insert(schema.settings).values({ id: 1, invoiceName: "Abdulla" });
  cib = (await createAccount({ name: "CIB", kind: "bank", openingBalanceMinor: 0 })).id;
  project = (await createProject({ name: "Shop site", area: "freelance" })).id;
  other = (await createProject({ name: "Blog", area: "freelance" })).id;
});

describe("your order of a project's items", () => {
  it("adds new milestones, payments and tasks at the bottom", async () => {
    const a = await createMilestone(project, { title: "Design", dueOn: "2027-01-20" });
    const b = await createMilestone(project, { title: "Build", dueOn: "2027-01-05" });
    expect((await listMilestones(project)).map((m) => m.title)).toEqual(["Design", "Build"]);
    expect([a.sortOrder, b.sortOrder]).toEqual([0, 1]);

    const t1 = await createTask({ title: "Wireframes", projectId: project });
    const t2 = await createTask({ title: "Logo", projectId: project });
    const daily = await createTask({ title: "Groceries" });
    expect([t1.sortOrder, t2.sortOrder, daily.sortOrder]).toEqual([0, 1, 0]);
  });

  it("keeps paid payments and done milestones where you put them, on the invoice too", async () => {
    const deposit = await createCollection(project, { title: "Deposit", amountMinor: 500_000, dueOn: "2027-01-01" });
    const balance = await createCollection(project, { title: "Balance", amountMinor: 1_000_000, dueOn: "2027-02-01" });
    await reorderProject(project, { kind: "collections", ids: [balance.id, deposit.id] });
    // Collecting the balance used to move it to the bottom
    await collect(balance.id, { accountId: cib });
    expect((await listCollections({ projectId: project })).map((c) => c.title)).toEqual(["Balance", "Deposit"]);

    const [design] = await listMilestones(project);
    await updateMilestone(design!.id, { done: true });
    expect((await listMilestones(project)).map((m) => m.title)).toEqual(["Design", "Build"]);

    const shared = await shareProject(project);
    const view = (await sharedView(shared.shareToken!))!;
    expect(view.payments.map((p) => [p.title, p.paid])).toEqual([
      ["Balance", true],
      ["Deposit", false],
    ]);
    expect(view.milestones.map((m) => m.title)).toEqual(["Design", "Build"]);
  });

  it("reorders part of a list and leaves the hidden ones in their places", async () => {
    const t3 = await createTask({ title: "Copy", projectId: project });
    const [t1, t2] = await listTasks({ project, doneDays: 0 });
    // Logo is done long ago and not on screen: only the open ones are sent
    await setTaskDone(t2!.id, true);
    await reorderProject(project, { kind: "tasks", ids: [t3.id, t1!.id] });
    expect((await listTasks({ project, doneDays: 30 })).map((t) => t.title)).toEqual(["Copy", "Logo", "Wireframes"]);
  });

  it("puts a task moved to another project at the bottom of that project", async () => {
    await createTask({ title: "Blog post", projectId: other });
    const [first] = await listTasks({ project, doneDays: 0 });
    const moved = await updateTask(first!.id, { projectId: other });
    expect(moved.sortOrder).toBe(1);
    expect((await listTasks({ project: other, doneDays: 0 })).map((t) => t.title)).toEqual(["Blog post", first!.title]);
  });

  it("refuses ids from another project", async () => {
    const [blog] = await listTasks({ project: other, doneDays: 0 });
    await expect(reorderProject(project, { kind: "tasks", ids: [blog!.id] })).rejects.toThrow(/not in this project/);
  });
});
