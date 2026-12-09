import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { listMessages } from "@/lib/messages";

/** ?view=inbox|projects|spam&q=search */
export const GET = route({ user: true, scopes: ["read"] }, { query: schemas.messageQuery }, async ({ query }) => ({
  items: await listMessages(query),
  nextCursor: null,
}));
