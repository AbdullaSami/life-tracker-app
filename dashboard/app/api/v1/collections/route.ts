import { z } from "zod";
import { route } from "@/lib/api";
import { listCollections } from "@/lib/collections";

/** Payments across projects; ?open=1 for the ones still to collect (to link an incoming SMS to one). */
export const GET = route({ user: true, scopes: ["read"] }, { query: z.object({ open: z.enum(["0", "1"]).optional() }) }, async ({ query }) => ({
  items: await listCollections({ openOnly: query.open === "1" }),
  nextCursor: null,
}));
