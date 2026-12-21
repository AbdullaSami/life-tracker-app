import "server-only";
import { z } from "zod";
import { currencies, projectAreas, schemas, taskPriorities } from "@life/domain";
import type { McpServer } from "@modelcontextprotocol/server";
import { HttpError } from "@/lib/api";
import { addAgentPlan, agentContext, createAgentProject, createAgentTasks } from "@/lib/agent";
import { assertProject } from "@/lib/collections";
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
      { title: def.title, description: def.description, inputSchema: def.inputSchema, annotations: def.write ? WRITE : READ },
      (args: unknown) => callTool(def, args),
    );
  }
}
