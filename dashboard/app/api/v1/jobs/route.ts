import { z } from "zod";
import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { createJob, listJobs } from "@/lib/work";

/** Active jobs; ?all=true includes the ones you stopped. */
export const GET = route({ user: true, scopes: ["read"] }, { query: z.object({ all: z.enum(["true", "false"]).optional() }) }, async ({ query }) => ({
  items: await listJobs(query.all === "true"),
  nextCursor: null,
}));
export const POST = route({ user: true }, { body: schemas.jobInput }, ({ body }) => createJob(body));
