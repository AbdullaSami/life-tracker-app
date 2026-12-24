import "server-only";
import { z } from "zod";
import { currencies, projectAreas, schemas, taskPriorities } from "@life/domain";
import type { McpServer } from "@modelcontextprotocol/server";
import { HttpError } from "@/lib/api";
import { addAgentPlan, agentContext, createAgentProject, createAgentTasks } from "@/lib/agent";
import { assertProject } from "@/lib/collections";
import { getDb, schema } from "@/db";
import { inArray } from "drizzle-orm";
import { deleteTransaction, getTransaction, listAccounts, listCategories, listTransactions, updateTransaction } from "@/lib/money";
import { hitRateLimit } from "@/lib/rate-limit";
import { listProjects, listTasks, projectForKey } from "@/lib/tasks";
import { AGENT_SCOPES } from "./config";

/**
 * The MCP connector's tools. Each one calls the same lib function as the agent API (docs: agent-api.md), with the
 * agent key's scopes, so the connector can do exactly what an "AI agent" key can and nothing more.
 *
 * Input schemas are plain zod objects (no transforms), so they turn into clean JSON Schema for the client. Each handler
 * then validates again with the domain schema the API uses, which converts pounds to piastres.
 */

/** Writes allowed per minute, across all write tools. */
export const WRITE_LIMIT = { count: 30, windowMs: 60_000 };

const isoTime = (what: string) => z.string().describe(`${what}: ISO 8601 time with an offset, like 2026-12-20T09:00:00+02:00`);
const isoDate = (what: string) => z.string().describe(`${what}: a date, YYYY-MM-DD`);

const taskItem = z.object({
  title: z.string().min(1).max(200),
  notes: z.string().max(5000).optional(),
  startAt: isoTime("When to begin").optional(),
  dueAt: isoTime("The deadline").optional(),
  priority: z.enum(taskPriorities).optional().describe("Defaults to normal"),
  ctaPhone: z.string().optional().describe("A phone number for a Call button on the task, like +20 100 123 4567"),
  ctaLabel: z.string().max(40).optional().describe('The Call button\'s label, like "Call Hany". Defaults to "Call"'),
  projectId: z.string().optional().describe("Makes it a project task. Ids come from get_planning_context or list_projects. Leave out for a daily task"),
  milestoneId: z.string().optional().describe("A milestone of that project, from get_planning_context"),
});

const payment = z.object({
  title: z.string().min(1).max(200),
  amount: z.number().positive().max(1_000_000_000).describe("In pounds (major units) of the project's currency, like 15000 or 2500.50. Not piastres"),
  dueOn: isoDate("When it is due").optional(),
  accountId: z.string().optional().describe("Where the money should land: an account id from get_planning_context"),
});

const milestone = z.object({
  title: z.string().min(1).max(200),
  notes: z.string().max(2000).optional(),
  dueOn: isoDate("When it is due").optional(),
  payments: z.array(payment).max(30).optional().describe("Payments tied to this milestone. Collecting the last one in the app marks the milestone done"),
});

const plan = {
  milestones: z.array(milestone).max(30).optional(),
  payments: z.array(payment).max(30).optional().describe("Payments not tied to a milestone"),
};

const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
/** Changes or removes what is already there: clients ask the user before each call. */
const CHANGE = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false } as const;

/** Piastres to pounds, for every amount the money tools return. */
const pounds = (minor: number) => minor / 100;
const toMinor = (amount: number) => Math.round(amount * 100);
const id = z.string().uuid();
const directions = ["in", "out", "transfer"] as const;

/** Transactions as the money tools return them: names next to ids, amounts in pounds, when the row was added and last changed. */
async function describeTransactions(txs: Awaited<ReturnType<typeof getTransaction>>[]) {
  if (!txs.length) return [];
  const [accounts, categories, stamps] = await Promise.all([
    listAccounts({ includeArchived: true }),
    listCategories({ includeArchived: true }),
    getDb().then((db) =>
      db
        .select({ id: schema.transactions.id, createdAt: schema.transactions.createdAt, updatedAt: schema.transactions.updatedAt })
        .from(schema.transactions)
        .where(inArray(schema.transactions.id, txs.map((x) => x.id))),
    ),
  ]);
  const account = new Map(accounts.map((a) => [a.id, a.name]));
  const category = new Map(categories.map((c) => [c.id, c.name]));
  const stamp = new Map(stamps.map((s) => [s.id, s]));
  return txs.map((x) => ({
    id: x.id,
    occurredAt: x.occurredAt,
    direction: x.direction,
    amount: pounds(x.amountMinor),
    currency: x.currency,
    accountId: x.accountId,
    account: account.get(x.accountId) ?? null,
    transferAccountId: x.transferAccountId,
    transferAccount: x.transferAccountId ? (account.get(x.transferAccountId) ?? null) : null,
    categoryId: x.categoryId,
    category: x.categoryId ? (category.get(x.categoryId) ?? null) : null,
    merchant: x.merchant,
    note: x.note,
    source: x.source,
    settlesTransactionId: x.settlesTransactionId,
    // A balance adjustment from a cash check: moves the balance only, never income or spending
    isAdjustment: x.isAdjustment,
    createdAt: stamp.get(x.id)?.createdAt.toISOString() ?? null,
    updatedAt: stamp.get(x.id)?.updatedAt.toISOString() ?? null,
  }));
}

type ToolOutput = { summary: string; data: unknown };

type ToolDef<S extends z.ZodObject = z.ZodObject> = {
  name: string;
  title: string;
  description: string;
  inputSchema: S;
  write: boolean;
  run: (args: z.output<S>) => Promise<ToolOutput>;
};

const tool = <S extends z.ZodObject>(def: ToolDef<S>) => def as unknown as ToolDef;

const count = (items: { created: boolean }[]) => items.filter((i) => i.created).length;

export const TOOLS: ToolDef[] = [
  tool({
    name: "get_planning_context",
    title: "Get planning context",
    description:
      "Start here. Returns today's date and timezone, open daily tasks (no project), open project tasks, each active project with its milestones and payments still to collect, and the accounts a payment can land in (id, name, currency, kind; no balances).",
    inputSchema: z.object({}),
    write: false,
    run: async () => {
      const ctx = await agentContext(AGENT_SCOPES);
      return {
        summary: `Today is ${ctx.today} (${ctx.timezone}). ${ctx.dailyTasks.length} open daily tasks, ${ctx.projectTasks.length} open project tasks, ${ctx.projects.length} active projects.`,
        data: ctx,
      };
    },
  }),
  tool({
    name: "list_tasks",
    title: "List tasks",
    description: "Open tasks, plus tasks finished in the last doneDays days (7 by default). Pass project to see one project's tasks.",
    inputSchema: z.object({
      project: z.string().optional().describe("A project id, to list only that project's tasks"),
      doneDays: z.number().int().min(0).max(365).optional().describe("Also include tasks finished in this many days. 0 for open tasks only. Defaults to 7"),
    }),
    write: false,
    run: async (args) => {
      const tasks = await listTasks(schemas.taskQuery.parse(args));
      return { summary: `${tasks.length} tasks.`, data: { tasks } };
    },
  }),
  tool({
    name: "list_projects",
    title: "List projects",
    description: "Every project with its status, area, due date, budget and income. Client share links are never included.",
    inputSchema: z.object({}),
    write: false,
    run: async () => {
      const projects = (await listProjects()).map((p) => projectForKey(p, AGENT_SCOPES));
      return { summary: `${projects.length} projects.`, data: { projects } };
    },
  }),
  tool({
    name: "add_tasks",
    title: "Add tasks",
    description:
      "Add up to 50 tasks to the Tasks tab. Without projectId a task is a daily task; with projectId (and optionally milestoneId) it is a project task. Give each task a startAt and a dueAt with the user's offset. For a phone call, set ctaPhone and a short ctaLabel. A task with the same title and deadline as an open task is skipped, so retrying is safe.",
    inputSchema: z.object({ tasks: z.array(taskItem).min(1).max(50) }),
    write: true,
    run: async (args) => {
      const input = schemas.agentTasksInput.parse(args);
      for (const projectId of new Set(input.tasks.map((t) => t.projectId).filter((id): id is string => !!id))) await assertProject(projectId);
      const result = await createAgentTasks(input);
      return { summary: `Created ${result.created.length} tasks, skipped ${result.skipped.length}.`, data: result };
    },
  }),
  tool({
    name: "create_project",
    title: "Create project",
    description:
      "Create a client project with its milestones and the payments under each. Amounts are in pounds (15000 or 2500.50), in the project's currency (EGP by default). accountId comes from get_planning_context. Safe to retry: a project with the same name is reused, a milestone with the same title is reused, and a payment with the same title, amount and milestone is skipped. Changing an amount creates a second payment, so fix amounts in the app.",
    inputSchema: z.object({
      name: z.string().min(1).max(120),
      area: z.enum(projectAreas),
      dueOn: isoDate("When the project is due").optional(),
      currency: z.enum(currencies).optional().describe("Defaults to EGP"),
      budget: z.number().positive().max(1_000_000_000).optional().describe("What you expect to spend, in pounds"),
      income: z.number().positive().max(1_000_000_000).optional().describe("What the client pays in total, in pounds"),
      ...plan,
    }),
    write: true,
    run: async (args) => {
      const r = await createAgentProject(args);
      const added = `${count(r.milestones)} milestones and ${count(r.payments)} payments added`;
      const kept = r.milestones.length - count(r.milestones) + r.payments.length - count(r.payments);
      return {
        summary: `${r.created ? "Created" : "Reused"} project "${r.project.name}": ${added}${kept ? `, ${kept} already there` : ""}.`,
        data: r,
      };
    },
  }),
  tool({
    name: "add_project_plan",
    title: "Add to a project's plan",
    description:
      "Add milestones and payments to a project you already have. Amounts are in pounds. Safe to retry: a milestone with the same title is reused and a payment with the same title, amount and milestone is skipped.",
    inputSchema: z.object({ projectId: z.string().describe("From get_planning_context or list_projects"), ...plan }),
    write: true,
    run: async ({ projectId, ...rest }) => {
      await assertProject(projectId);
      const r = await addAgentPlan(projectId, rest);
      return { summary: `Added ${count(r.milestones)} milestones and ${count(r.payments)} payments.`, data: r };
    },
  }),
];

/**
 * Money tools: read accounts with balances and transactions, and change or delete one transaction. Balances come from
 * listAccounts, the same numbers the app shows. Edits go through updateTransaction / deleteTransaction, like the app.
 */
TOOLS.push(
  tool({
    name: "list_accounts",
    title: "List accounts with balances",
    description:
      "Every account (bank, cash, wallet...) with its current balance and opening balance, in pounds of the account's currency. The balance is the opening balance plus money in, minus money out, minus transfers out, plus transfers in.",
    inputSchema: z.object({ includeArchived: z.boolean().optional().describe("Also list archived accounts. Defaults to false") }),
    write: false,
    run: async ({ includeArchived }) => {
      const accounts = (await listAccounts({ includeArchived: !!includeArchived })).map((a) => ({
        id: a.id,
        name: a.name,
        kind: a.kind,
        currency: a.currency,
        isSavings: a.isSavings,
        archived: a.archived,
        openingBalance: pounds(a.openingBalanceMinor),
        balance: pounds(a.balanceMinor),
      }));
      return { summary: `${accounts.length} accounts.`, data: { accounts } };
    },
  }),
  tool({
    name: "list_transactions",
    title: "List transactions",
    description:
      "Transactions, newest first, with account and category names, amounts in pounds, and when each row was added (createdAt) and last changed (updatedAt). Filter by account (as the account or as a transfer's other side), a date range in the user's timezone, direction or text. Page with nextCursor.",
    inputSchema: z.object({
      accountId: id.optional().describe("Only this account's transactions, including transfers into it. Ids from list_accounts"),
      from: isoDate("First day").optional(),
      to: isoDate("Last day").optional(),
      direction: z.enum(directions).optional(),
      q: z.string().max(100).optional().describe("Text in the merchant or the note"),
      limit: z.number().int().min(1).max(200).optional().describe("Defaults to 50"),
      cursor: z.string().optional().describe("nextCursor from the previous page"),
    }),
    write: false,
    run: async (args) => {
      const page = await listTransactions({ ...args, limit: args.limit ?? 50 });
      const transactions = await describeTransactions(page.items);
      return { summary: `${transactions.length} transactions${page.nextCursor ? ", more with nextCursor" : ""}.`, data: { transactions, nextCursor: page.nextCursor } };
    },
  }),
  tool({
    name: "update_transaction",
    title: "Change a transaction",
    description:
      "Change one transaction, as editing it in the app does. Send only the fields to change. amount is in pounds. A transfer needs transferAccountId. Ask the user before calling: it changes their balances.",
    inputSchema: z.object({
      id: id.describe("From list_transactions"),
      amount: z.number().positive().max(1_000_000_000).optional().describe("In pounds, like 1500 or 65.50"),
      direction: z.enum(directions).optional(),
      accountId: id.optional(),
      transferAccountId: id.nullable().optional().describe("The account a transfer goes to"),
      categoryId: id.nullable().optional(),
      occurredAt: isoTime("When it happened").optional(),
      merchant: z.string().max(120).nullable().optional(),
      note: z.string().max(500).nullable().optional(),
    }),
    write: true,
    run: async ({ id: txId, amount, ...rest }) => {
      const before = (await describeTransactions([await getTransaction(txId)]))[0];
      const updated = await updateTransaction(txId, { ...rest, ...(amount !== undefined ? { amountMinor: toMinor(amount) } : {}) }, "connector");
      const after = (await describeTransactions([updated]))[0];
      return { summary: "Changed the transaction.", data: { before, after } };
    },
  }),
  tool({
    name: "delete_transaction",
    title: "Delete a transaction",
    description: "Delete one transaction for good, as deleting it in the app does. Ask the user before calling: it changes their balances and can't be undone.",
    inputSchema: z.object({ id: id.describe("From list_transactions") }),
    write: true,
    run: async ({ id: txId }) => {
      const deleted = (await describeTransactions([await getTransaction(txId)]))[0];
      await deleteTransaction(txId, "connector");
      return { summary: "Deleted the transaction.", data: { deleted } };
    },
  }),
);

/** Tools that change or remove what is already there. */
const CHANGES = new Set(["update_transaction", "delete_transaction"]);

export type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

const errorResult = (text: string): ToolResult => ({ content: [{ type: "text", text }], isError: true });

/** Runs one tool. Bad input, a missing project and the write limit come back as tool errors Claude can read. */
export async function callTool(def: ToolDef, rawArgs: unknown): Promise<ToolResult> {
  try {
    const args = def.inputSchema.parse(rawArgs ?? {});
    if (def.write && !(await hitRateLimit("mcp:write", WRITE_LIMIT.count, WRITE_LIMIT.windowMs))) {
      return errorResult(`Too many changes: at most ${WRITE_LIMIT.count} a minute. Wait a minute, then retry the same call.`);
    }
    const out = await def.run(args);
    return { content: [{ type: "text", text: `${out.summary}\n\n${JSON.stringify(out.data)}` }] };
  } catch (err) {
    if (err instanceof HttpError) return errorResult(err.message);
    if (err instanceof z.ZodError) return errorResult(`Some fields are not valid: ${err.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ")}`);
    throw err;
  }
}

/** Registers every tool on an MCP server. */
export function registerTools(server: Pick<McpServer, "registerTool">) {
  for (const def of TOOLS) {
    server.registerTool(
      def.name,
      { title: def.title, description: def.description, inputSchema: def.inputSchema, annotations: CHANGES.has(def.name) ? CHANGE : def.write ? WRITE : READ },
      (args: unknown) => callTool(def, args),
    );
  }
}
