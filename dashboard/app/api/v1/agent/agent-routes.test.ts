import { beforeAll, describe, expect, it, vi } from "vitest";

// Route handlers outside a Next.js request: no Clerk session, and no request scope for connection().
vi.mock("@clerk/nextjs/server", () => ({ auth: async () => ({ userId: null }) }));
vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<typeof import("next/server")>()), connection: async () => {} }));

import { schema } from "@/db";
import { freshDb } from "@/test/db";
import { createApiKey } from "@/lib/api-keys";
import { listCollections } from "@/lib/collections";
import { getProject } from "@/lib/tasks";
import { POST as createProjectRoute } from "./projects/route";
import { POST as addPlanRoute } from "./projects/[id]/plan/route";

let key: string;

beforeAll(async () => {
  const db = await freshDb();
  await db.insert(schema.settings).values({ id: 1 });
  key = (await createApiKey({ name: "Claude agent", scopes: ["projects:write", "tasks:write"] })).secret;
});

const post = (url: string, body: unknown) =>
  new Request(url, { method: "POST", headers: { "x-api-key": key, "content-type": "application/json" }, body: JSON.stringify(body) });

describe("agent project routes", () => {
  it("store pounds as piastres once", async () => {
    const res = await createProjectRoute(
      post("http://localhost/api/v1/agent/projects", {
        name: "Route Co site",
        area: "freelance",
        income: 30000,
        milestones: [{ title: "Design", payments: [{ title: "First half", amount: 15000 }] }],
      }),
      { params: Promise.resolve({}) },
    );
    expect(res.status).toBe(201);
    const { project } = await res.json();
    expect((await getProject(project.id))?.incomeMinor).toBe(3_000_000);

    const plan = await addPlanRoute(post(`http://localhost/api/v1/agent/projects/${project.id}/plan`, { payments: [{ title: "Extra", amount: 250.5 }] }), {
      params: Promise.resolve({ id: project.id }),
    });
    expect(plan.status).toBe(201);
    const amounts = Object.fromEntries((await listCollections({ projectId: project.id })).map((c) => [c.title, c.amountMinor]));
    expect(amounts).toEqual({ "First half": 1_500_000, Extra: 25_050 });
  });

  it("still answer 400 with the field for a bad body", async () => {
    const res = await createProjectRoute(post("http://localhost/api/v1/agent/projects", { name: "X", area: "nowhere" }), { params: Promise.resolve({}) });
    expect(res.status).toBe(400);
    expect(JSON.stringify(await res.json())).toContain("area");
  });
});
