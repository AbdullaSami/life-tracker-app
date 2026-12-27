import "server-only";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { schemas, type Collection, type CollectionInput, type CollectionPatch, type CollectInput, type Milestone, type MilestoneInput, type MilestonePatch, type Transaction } from "@life/domain";
import { getDb, schema } from "@/db";
import { badRequest, notFound } from "@/lib/api";
import { createTransaction } from "@/lib/money/transactions";
import { patchTransactionRow } from "@/lib/money/history";

const m = schema.milestones;
const c = schema.collections;

// ---------- Milestones ----------
const toMilestone = (r: typeof m.$inferSelect): Milestone => ({
  id: r.id,
  projectId: r.projectId,
  title: r.title,
  notes: r.notes,
  dueOn: r.dueOn,
  done: r.done,
  completedAt: r.completedAt?.toISOString() ?? null,
  sortOrder: r.sortOrder,
});

/** A project's milestones in your order (done ones stay where you put them). Across projects: open ones first, by date. */
export async function listMilestones(projectId?: string): Promise<Milestone[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(m)
    .where(projectId ? eq(m.projectId, projectId) : undefined)
    .orderBy(...(projectId ? [asc(m.sortOrder), asc(m.createdAt)] : [asc(m.done), sql`${m.dueOn} asc nulls last`, asc(m.sortOrder), asc(m.createdAt)]));
  return rows.map(toMilestone);
}

/** The place after the last of a project's milestones, payments or tasks: new ones go to the bottom of your order. */
export async function nextSortOrder(table: typeof m | typeof c | typeof schema.tasks, projectId: string): Promise<number> {
  const db = await getDb();
  const [row] = await db.select({ n: sql<number>`coalesce(max(${table.sortOrder}) + 1, 0)::int` }).from(table).where(eq(table.projectId, projectId));
  return row?.n ?? 0;
}

export async function createMilestone(projectId: string, input: MilestoneInput): Promise<Milestone> {
  const data = schemas.milestoneInput.parse(input);
  await assertProject(projectId);
  const db = await getDb();
  const [row] = await db
    .insert(m)
    .values({ projectId, title: data.title, notes: data.notes ?? null, dueOn: data.dueOn ?? null, done: data.done ?? false, completedAt: data.done ? new Date() : null, sortOrder: await nextSortOrder(m, projectId) })
    .returning();
  return toMilestone(row!);
}

export async function updateMilestone(id: string, patch: MilestonePatch): Promise<Milestone> {
  const data = schemas.milestonePatch.parse(patch);
  const db = await getDb();
  const values: Partial<typeof m.$inferInsert> = { ...data };
  if (data.done !== undefined) values.completedAt = data.done ? new Date() : null;
  const [row] = await db.update(m).set(values).where(eq(m.id, id)).returning();
  if (!row) throw notFound("Milestone");
  return toMilestone(row);
}

/** Its tasks and collections stay, without the milestone. */
export async function deleteMilestone(id: string): Promise<void> {
  const db = await getDb();
  const gone = await db.delete(m).where(eq(m.id, id)).returning({ id: m.id });
  if (!gone.length) throw notFound("Milestone");
}

// ---------- Collections ----------
const toCollection = (r: typeof c.$inferSelect): Collection => ({
  id: r.id,
  projectId: r.projectId,
  milestoneId: r.milestoneId,
  title: r.title,
  amountMinor: r.amountMinor,
  currency: r.currency as Collection["currency"],
  dueOn: r.dueOn,
  accountId: r.accountId,
  transactionId: r.transactionId,
  // The transaction can be deleted later: then the payment is open again.
  collectedAt: r.transactionId ? (r.collectedAt?.toISOString() ?? null) : null,
  sortOrder: r.sortOrder,
});

export async function assertProject(id: string) {
  const db = await getDb();
  const [p] = await db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.id, id));
  if (!p) throw notFound("Project");
}

/** A project's payments in your order (paid ones stay where you put them; the invoice follows it), or every open payment across projects by due date when `openOnly` and no project. */
export async function listCollections(opts: { projectId?: string; openOnly?: boolean } = {}): Promise<Collection[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(c)
    .where(and(opts.projectId ? eq(c.projectId, opts.projectId) : undefined, opts.openOnly ? isNull(c.transactionId) : undefined))
    .orderBy(...(opts.projectId ? [asc(c.sortOrder), asc(c.createdAt)] : [sql`${c.transactionId} is not null`, sql`${c.dueOn} asc nulls last`, asc(c.createdAt)]));
  return rows.map(toCollection);
}

export async function createCollection(projectId: string, input: CollectionInput): Promise<Collection> {
  const data = schemas.collectionInput.parse(input);
  const db = await getDb();
  const [project] = await db.select().from(schema.projects).where(eq(schema.projects.id, projectId));
  if (!project) throw notFound("Project");
  const [row] = await db
    .insert(c)
    .values({
      projectId,
      milestoneId: data.milestoneId ?? null,
      title: data.title,
      amountMinor: data.amountMinor,
      currency: data.currency ?? project.currency,
      dueOn: data.dueOn ?? null,
      accountId: data.accountId ?? null,
      sortOrder: await nextSortOrder(c, projectId),
    })
    .returning();
  return toCollection(row!);
}

export async function updateCollection(id: string, patch: CollectionPatch): Promise<Collection> {
  const data = schemas.collectionPatch.parse(patch);
  const db = await getDb();
  const [current] = await db.select().from(c).where(eq(c.id, id));
  if (!current) throw notFound("Collection");
  // Once the money is in your account, its amount and account are the transaction's: change those there.
  if (current.transactionId && (data.amountMinor !== undefined || data.accountId !== undefined || data.currency !== undefined)) {
    throw badRequest("This payment is collected. Change the amount or account on its transaction.");
  }
  const [row] = await db.update(c).set(data).where(eq(c.id, id)).returning();
  if (!row) throw notFound("Collection");
  return toCollection(row);
}

/** A collected payment stays in your money records: only the plan goes. */
export async function deleteCollection(id: string): Promise<void> {
  const db = await getDb();
  const gone = await db.delete(c).where(eq(c.id, id)).returning({ id: c.id });
  if (!gone.length) throw notFound("Collection");
}

/** A milestone is done once every payment tied to it has landed. Called whenever a payment is collected. */
async function completeMilestoneIfPaid(milestoneId: string | null) {
  if (!milestoneId) return;
  const db = await getDb();
  const [open] = await db.select({ id: c.id }).from(c).where(and(eq(c.milestoneId, milestoneId), isNull(c.transactionId))).limit(1);
  if (open) return;
  await db.update(m).set({ done: true, completedAt: new Date() }).where(and(eq(m.id, milestoneId), eq(m.done, false)));
}

/** Mark a payment collected by an existing income transaction (an SMS, usually). Also tags the transaction with the project. */
export async function linkCollectionPayment(collectionId: string, tx: { id: string; direction: string; accountId: string; occurredAt: Date }): Promise<Collection> {
  const db = await getDb();
  const [row] = await db.select().from(c).where(eq(c.id, collectionId));
  if (!row) throw notFound("Collection");
  if (row.transactionId && row.transactionId !== tx.id) throw badRequest("This payment is already collected");
  if (tx.direction !== "in") throw badRequest("Only money coming in can collect a payment");
  const [updated] = await db
    .update(c)
    .set({ transactionId: tx.id, collectedAt: tx.occurredAt, accountId: tx.accountId })
    .where(eq(c.id, collectionId))
    .returning();
  await patchTransactionRow(tx.id, { projectId: row.projectId }, "system");
  await completeMilestoneIfPaid(row.milestoneId);
  return toCollection(updated!);
}

/** The money arrived: record it as income in the chosen account (default: the one planned), or link a transaction you already have. */
export async function collect(id: string, input: CollectInput = {}): Promise<{ collection: Collection; transaction: Transaction | null }> {
  const data = schemas.collectInput.parse(input);
  const db = await getDb();
  const [row] = await db.select().from(c).where(eq(c.id, id));
  if (!row) throw notFound("Collection");
  if (row.transactionId) throw badRequest("This payment is already collected");

  if (data.transactionId) {
    const [tx] = await db.select().from(schema.transactions).where(eq(schema.transactions.id, data.transactionId));
    if (!tx) throw notFound("Transaction");
    return { collection: await linkCollectionPayment(id, tx), transaction: null };
  }

  const accountId = data.accountId ?? row.accountId;
  if (!accountId) throw badRequest("Pick the account the money landed in");
  const [project] = await db.select({ name: schema.projects.name }).from(schema.projects).where(eq(schema.projects.id, row.projectId));
  const transaction = await createTransaction(
    {
      accountId,
      direction: "in",
      amountMinor: data.amountMinor ?? row.amountMinor,
      currency: row.currency as Transaction["currency"],
      merchant: project?.name ?? null,
      note: row.title,
      occurredAt: data.occurredAt,
      projectId: row.projectId,
    },
    "manual",
  );
  const [updated] = await db.update(c).set({ transactionId: transaction.id, collectedAt: new Date(transaction.occurredAt), accountId }).where(eq(c.id, id)).returning();
  await completeMilestoneIfPaid(row.milestoneId);
  return { collection: toCollection(updated!), transaction };
}
