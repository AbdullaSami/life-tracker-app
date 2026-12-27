import "server-only";
import { asc, eq, sql } from "drizzle-orm";
import { mergeOrder, schemas, type ProjectOrderInput } from "@life/domain";
import { getDb, schema } from "@/db";
import { badRequest } from "@/lib/api";
import { assertProject } from "@/lib/collections";

const tables = { tasks: schema.tasks, milestones: schema.milestones, collections: schema.collections } as const;
const names = { tasks: "tasks", milestones: "milestones", collections: "payments" } as const;

/**
 * Save your drag and drop order of a project's tasks, milestones or payments.
 * `ids` may be only what one screen shows: the rest keep their places, and the whole order is rewritten 0..n-1 in one statement.
 */
export async function reorderProject(projectId: string, input: ProjectOrderInput): Promise<{ kind: ProjectOrderInput["kind"]; ids: string[] }> {
  const { kind, ids } = schemas.projectOrderInput.parse(input);
  await assertProject(projectId);
  const table = tables[kind];
  const db = await getDb();
  const rows = await db.select({ id: table.id }).from(table).where(eq(table.projectId, projectId)).orderBy(asc(table.sortOrder), asc(table.createdAt));
  const all = rows.map((r) => r.id);
  const known = new Set(all);
  if (ids.some((id) => !known.has(id))) throw badRequest(`Some of these ${names[kind]} are not in this project. Refresh and try again.`);
  const order = mergeOrder(all, ids);
  if (order.length) {
    const values = sql.join(
      order.map((id, n) => sql`(${id}::uuid, ${n}::int)`),
      sql`, `,
    );
    await db.execute(sql`update ${table} set sort_order = v.n from (values ${values}) as v(id, n) where ${table.id} = v.id and ${table.projectId} = ${projectId}`);
  }
  return { kind, ids: order };
}
