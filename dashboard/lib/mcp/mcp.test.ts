import { beforeAll, describe, expect, it, vi } from "vitest";
import { schema } from "@/db";
import { freshDb } from "@/test/db";
import { createAccount, createTransaction, getAccount, listTransactions } from "@/lib/money";
import { shareProject } from "@/lib/share";
import { createProject, listProjects, listTasks } from "@/lib/tasks";
import { listCollections } from "@/lib/collections";
import { readMcpConfig } from "./config";
import { createMcpRoute, isOwner } from "./handler";
import { TOOLS, WRITE_LIMIT, callTool, registerTools } from "./tools";

vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date("2026-12-21T10:00:00Z"));

const call = (name: string, args: unknown = {}) => callTool(TOOLS.find((t) => t.name === name)!, args);
const textOf = (r: { content: { text: string }[] }) => r.content[0].text;
const dataOf = (r: { content: { text: string }[] }) => JSON.parse(textOf(r).split("\n\n").slice(1).join("\n\n"));

let cib: string, cash: string, shared: string, shareToken: string;

beforeAll(async () => {
  const db = await freshDb();
  await db.insert(schema.settings).values({ id: 1 });
  cib = (await createAccount({ name: "CIB", kind: "bank", openingBalanceMinor: 1_234_500 })).id;
  cash = (await createAccount({ name: "Cash", kind: "cash", openingBalanceMinor: 101_900 })).id;
  shared = (await createProject({ name: "Shared site", area: "freelance", incomeMinor: 1_000_000 })).id;
  shareToken = (await shareProject(shared)).shareToken!;
});

describe("connector settings", () => {
  const on = { MCP_ENABLED: "1", OWNER_USER_ID: "user_owner", MCP_RESOURCE_URL: "https://life.example.com/api/mcp" };

  it("is off unless MCP_ENABLED=1", () => {
    expect(readMcpConfig({ ...on, MCP_ENABLED: undefined }).ok).toBe(false);
    expect(readMcpConfig({ ...on, MCP_ENABLED: "0" }).ok).toBe(false);
    expect(readMcpConfig(on)).toEqual({ ok: true, config: { resourceUrl: on.MCP_RESOURCE_URL, ownerUserId: "user_owner" } });
  });

  it("refuses to start without an owner or a resource URL", () => {
    expect(readMcpConfig({ ...on, OWNER_USER_ID: "" })).toMatchObject({ ok: false, reason: expect.stringContaining("OWNER_USER_ID") });
    expect(readMcpConfig({ ...on, MCP_RESOURCE_URL: undefined })).toMatchObject({ ok: false, reason: expect.stringContaining("MCP_RESOURCE_URL") });
  });

  it("needs https, except on localhost", () => {
    expect(readMcpConfig({ ...on, MCP_RESOURCE_URL: "http://life.example.com/api/mcp" }).ok).toBe(false);
    expect(readMcpConfig({ ...on, MCP_RESOURCE_URL: "http://localhost:3000/api/mcp" }).ok).toBe(true);
  });
});

describe("tool list", () => {
  it("registers 10 tools: 5 read-only, 3 adding writes, 2 that change or delete", () => {
    const registered: { name: string; config: { annotations: Record<string, boolean> } }[] = [];
    registerTools({ registerTool: ((name: string, config: { annotations: Record<string, boolean> }) => registered.push({ name, config })) as never });
    expect(registered.map((r) => r.name)).toEqual([
      "get_planning_context",
      "list_tasks",
      "list_projects",
      "add_tasks",
      "create_project",
      "add_project_plan",
      "list_accounts",
      "list_transactions",
      "update_transaction",
      "delete_transaction",
    ]);
    expect(registered.filter((r) => r.config.annotations.destructiveHint).map((r) => r.name)).toEqual(["update_transaction", "delete_transaction"]);
    expect(registered.filter((r) => r.config.annotations.readOnlyHint).map((r) => r.name)).toEqual([
      "get_planning_context",
      "list_tasks",
      "list_projects",
      "list_accounts",
      "list_transactions",
    ]);
  });
});

describe("money tools", () => {
  it("lists accounts with the same balances the app shows, in pounds", async () => {
    const tx = await createTransaction({ accountId: cib, direction: "transfer", transferAccountId: cash, amountMinor: 150_000, note: "ATM" }, "manual");
    const accounts = dataOf(await call("list_accounts")).accounts;
    const c = accounts.find((a: { id: string }) => a.id === cash);
    expect(c).toMatchObject({ name: "Cash", kind: "cash", openingBalance: 1019, balance: 2519 });
    expect(c.balance * 100).toBe((await getAccount(cash)).balanceMinor);
    expect(accounts.find((a: { id: string }) => a.id === cib).balance).toBe(10_845);

    const listed = dataOf(await call("list_transactions", { accountId: cash, from: "2026-12-21", to: "2026-12-21" })).transactions;
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ id: tx.id, direction: "transfer", amount: 1500, account: "CIB", transferAccount: "Cash", note: "ATM" });
    expect(listed[0].createdAt).toBeTruthy();
    expect(listed[0].updatedAt).toBeTruthy();
    expect(dataOf(await call("list_transactions", { accountId: cash, from: "2026-12-22" })).transactions).toHaveLength(0);
  });

  it("changes a transaction in pounds, showing before and after", async () => {
    const tx = await createTransaction({ accountId: cash, direction: "out", amountMinor: 75_000, note: "Lunch" }, "manual");
    const r = await call("update_transaction", { id: tx.id, amount: 80, direction: "out", note: "Lunch out" });
    expect(r.isError).toBeUndefined();
    expect(dataOf(r)).toMatchObject({ before: { amount: 750, note: "Lunch" }, after: { amount: 80, note: "Lunch out", account: "Cash" } });
    const bad = await call("update_transaction", { id: tx.id, direction: "transfer", transferAccountId: null });
    expect(bad).toMatchObject({ isError: true });
    expect(textOf(bad)).toContain("transfer needs");
  });

  it("deletes a transaction, and the balance follows", async () => {
    const before = (await getAccount(cash)).balanceMinor;
    const tx = await createTransaction({ accountId: cash, direction: "in", amountMinor: 150_000, note: "Duplicate" }, "manual");
    expect((await getAccount(cash)).balanceMinor).toBe(before + 150_000);
    const r = await call("delete_transaction", { id: tx.id });
    expect(dataOf(r).deleted).toMatchObject({ id: tx.id, amount: 1500, direction: "in" });
    expect((await getAccount(cash)).balanceMinor).toBe(before);
    expect((await listTransactions({ q: "Duplicate" })).items).toHaveLength(0);
    expect(await call("delete_transaction", { id: tx.id })).toMatchObject({ isError: true });
  });
});

describe("read tools", () => {
  it("gives the planning context without client links or balances", async () => {
    const r = await call("get_planning_context");
    expect(r.isError).toBeUndefined();
    expect(textOf(r)).toContain("Today is 2026-12-21");
    expect(textOf(r)).not.toContain(shareToken);
    const ctx = dataOf(r);
    expect(ctx.projects.find((p: { id: string }) => p.id === shared)).toMatchObject({ shareToken: null });
    expect(ctx.accounts.find((a: { id: string }) => a.id === cib)).toEqual({ id: cib, name: "CIB", currency: "EGP", kind: "bank" });
    expect(textOf(r)).not.toContain("1234500");
  });

  it("lists projects without client links", async () => {
    const r = await call("list_projects");
    expect(textOf(r)).not.toContain(shareToken);
    expect(dataOf(r).projects.length).toBe((await listProjects()).length);
  });
});

describe("add_tasks", () => {
  it("adds daily and project tasks, and skips them on a retry", async () => {
    const args = {
      tasks: [
        { title: "Call Hany about the invoice", dueAt: "2026-12-21T12:00:00+02:00", ctaPhone: "+20 100 123 4567", ctaLabel: "Call Hany", priority: "high" },
        { title: "Send the design", projectId: shared, dueAt: "2026-12-22T17:00:00+02:00" },
      ],
    };
    const first = await call("add_tasks", args);
    expect(textOf(first)).toMatch(/^Created 2 tasks, skipped 0\./);
    expect(dataOf(first).created[0]).toMatchObject({ source: "agent", ctaLabel: "Call Hany", projectId: null });
    const again = await call("add_tasks", args);
    expect(textOf(again)).toMatch(/^Created 0 tasks, skipped 2\./);
    expect((await listTasks({ doneDays: 0 })).filter((t) => t.title === "Send the design")).toHaveLength(1);
    const listed = dataOf(await call("list_tasks", { project: shared, doneDays: 0 })).tasks;
    expect(listed.map((t: { title: string }) => t.title)).toEqual(["Send the design"]);
  });

  it("refuses an unknown project and bad input as tool errors", async () => {
    const unknown = await call("add_tasks", { tasks: [{ title: "X", projectId: "00000000-0000-4000-8000-000000000000" }] });
    expect(unknown).toMatchObject({ isError: true });
    expect(textOf(unknown)).toContain("Project not found");
    const bad = await call("add_tasks", { tasks: [{ title: "Y", dueAt: "tomorrow" }] });
    expect(bad).toMatchObject({ isError: true });
    expect(textOf(bad)).toContain("tasks.0.dueAt");
    expect((await listTasks({ doneDays: 0 })).some((t) => t.title === "X" || t.title === "Y")).toBe(false);
  });
});

describe("create_project and add_project_plan", () => {
  it("stores pounds as piastres once, and adds nothing twice on a retry", async () => {
    const args = {
      name: "Connector Co site",
      area: "freelance",
      income: 30000,
      budget: 5000,
      milestones: [{ title: "Design", dueOn: "2026-12-30", payments: [{ title: "First half", amount: 15000, accountId: cib }] }],
      payments: [{ title: "Domain refund", amount: 250.5 }],
    };
    const r = await call("create_project", args);
    expect(textOf(r)).toMatch(/^Created project "Connector Co site": 1 milestones and 2 payments added\./);
    const { project } = dataOf(r);
    expect(project).toMatchObject({ incomeMinor: 3_000_000, budgetMinor: 500_000, shareToken: null });
    const payments = await listCollections({ projectId: project.id });
    expect(payments.map((p) => [p.title, p.amountMinor, p.accountId]).sort()).toEqual([
      ["Domain refund", 25_050, null],
      ["First half", 1_500_000, cib],
    ]);

    const again = await call("create_project", args);
    expect(textOf(again)).toMatch(/^Reused project "Connector Co site": 0 milestones and 0 payments added, 3 already there\./);
    expect(await listCollections({ projectId: project.id })).toHaveLength(2);
  });

  it("adds to an existing project's plan", async () => {
    const id = (await listProjects()).find((p) => p.name === "Connector Co site")!.id;
    const r = await call("add_project_plan", { projectId: id, milestones: [{ title: "Launch", payments: [{ title: "Second half", amount: 15000 }] }] });
    expect(textOf(r)).toMatch(/^Added 1 milestones and 1 payments\./);
    expect((await listCollections({ projectId: id })).find((p) => p.title === "Second half")?.amountMinor).toBe(1_500_000);
  });

  it("refuses an unknown project", async () => {
    const r = await call("add_project_plan", { projectId: "00000000-0000-4000-8000-000000000000", payments: [{ title: "X", amount: 1 }] });
    expect(r).toMatchObject({ isError: true });
    expect(textOf(r)).toContain("Project not found");
  });
});

describe("write limit", () => {
  it(`allows ${WRITE_LIMIT.count} writes a minute`, async () => {
    vi.setSystemTime(new Date("2026-12-21T11:00:00Z"));
    const unknown = { projectId: "00000000-0000-4000-8000-000000000000" };
    for (let i = 0; i < WRITE_LIMIT.count; i++) expect(textOf(await call("add_project_plan", unknown))).toContain("Project not found");
    expect(textOf(await call("add_project_plan", unknown))).toContain("Too many changes");
    expect((await call("list_projects")).isError).toBeUndefined();
    vi.setSystemTime(new Date("2026-12-21T11:01:01Z"));
    expect(textOf(await call("add_project_plan", unknown))).toContain("Project not found");
  });
});

describe("the /api/mcp route", () => {
  const config = { resourceUrl: "https://life.example.com/api/mcp", ownerUserId: "user_owner" };
  const audiences: unknown[] = [];
  const tokenKinds: unknown[] = [];
  const authFor = (userId: string) => ({
    isAuthenticated: true,
    tokenType: "oauth_token",
    id: "oat_1",
    subject: userId,
    userId,
    clientId: "client_claude",
    scopes: ["profile", "email"],
    getToken: async () => null,
  });
  /**
   * Stands in for Clerk's Backend API, which checks signature, issuer, expiry, token type and audience. Each token
   * name says what it is; the audience check compares the token's `aud` with the audience the route asked for.
   */
  const tokens: Record<string, { userId: string; aud: string; type?: "session_token"; expired?: boolean }> = {
    "owner-token": { userId: "user_owner", aud: config.resourceUrl },
    "other-token": { userId: "user_other", aud: config.resourceUrl },
    "wrong-audience-token": { userId: "user_owner", aud: "https://other.example.com/api/mcp" },
    "expired-token": { userId: "user_owner", aud: config.resourceUrl, expired: true },
    "session-token": { userId: "user_owner", aud: config.resourceUrl, type: "session_token" },
  };
  const rejected = (reason: string) => ({ isAuthenticated: false, reason, message: `Clerk rejected the token (${reason})` });
  const clerkClient = {
    authenticateRequest: async (req: Request, opts: { audience?: string | string[]; acceptsToken?: unknown }) => {
      audiences.push(opts.audience);
      tokenKinds.push(opts.acceptsToken);
      const t = tokens[req.headers.get("authorization")?.replace(/^Bearer /, "") ?? ""];
      if (!t) return rejected("token-invalid");
      if (t.type === "session_token" && opts.acceptsToken === "oauth_token") return rejected("token-type-mismatch");
      if (t.expired) return rejected("token-expired");
      if (![opts.audience].flat().includes(t.aud)) return rejected("token-invalid-audience");
      return { isAuthenticated: true, toAuth: () => authFor(t.userId) };
    },
  };
  const route = createMcpRoute(config, { clerkClient: clerkClient as never });
  const rpc = (body: unknown, token?: string) =>
    route(
      new Request(config.resourceUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": "2025-06-18",
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      }),
    );
  /** The JSON-RPC answer, whether it came as JSON or as one SSE event. */
  const answer = async (res: Response) => {
    const text = await res.text();
    const json = text.trim().startsWith("{") ? text : text.split("\n").find((l) => l.startsWith("data: "))!.slice(6);
    return JSON.parse(json);
  };

  it("asks for sign-in, pointing at the protected resource metadata", async () => {
    const res = await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain('resource_metadata="https://life.example.com/.well-known/oauth-protected-resource/api/mcp"');
    expect(res.headers.get("access-control-expose-headers")).toContain("WWW-Authenticate");
    expect((await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, "bad-token")).status).toBe(401);
  });

  it("answers an expired, wrong-audience or session token with an invalid_token challenge", async () => {
    for (const token of ["expired-token", "wrong-audience-token", "session-token"]) {
      const res = await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, token);
      expect(res.status, token).toBe(401);
      expect(res.headers.get("www-authenticate"), token).toContain('error="invalid_token"');
      expect(res.headers.get("www-authenticate"), token).toContain("resource_metadata=");
    }
    expect(new Set(tokenKinds)).toEqual(new Set(["oauth_token"]));
  });

  it("refuses a token of another Clerk user", async () => {
    const res = await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, "other-token");
    expect(res.status).toBe(403);
  });

  it("serves the owner, with the token checked against this endpoint", async () => {
    const list = await answer(await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, "owner-token"));
    expect(list.result.tools.map((t: { name: string }) => t.name)).toEqual(TOOLS.map((t) => t.name));
    expect(audiences.at(-1)).toEqual(config.resourceUrl);
    const ctx = await answer(await rpc({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "get_planning_context", arguments: {} } }, "owner-token"));
    expect(ctx.result.content[0].text).toContain("Today is");
    expect(ctx.result.content[0].text).not.toContain(shareToken);
  });

  it("serves repeated and concurrent calls, a fresh server each time", async () => {
    const calls = Array.from({ length: 12 }, (_, i) =>
      rpc({ jsonrpc: "2.0", id: i, method: "tools/call", params: { name: i % 2 ? "list_projects" : "get_planning_context", arguments: {} } }, "owner-token").then(answer),
    );
    const results = await Promise.all(calls);
    results.forEach((r, i) => {
      expect(r.id).toBe(i);
      expect(r.result.isError).toBeFalsy();
      expect(r.result.content[0].text).toMatch(i % 2 ? /projects\./ : /^Today is/);
    });
    for (let i = 0; i < 3; i++) expect((await answer(await rpc({ jsonrpc: "2.0", id: 100 + i, method: "tools/list" }, "owner-token"))).result.tools).toHaveLength(TOOLS.length);
  });

  it("only trusts auth info Clerk verified", () => {
    expect(isOwner({ token: "t", clientId: "c", scopes: [], extra: { userId: "user_owner", verifiedBy: "clerk" } }, "user_owner")).toBe(false);
    expect(isOwner(undefined, "user_owner")).toBe(false);
  });
});
