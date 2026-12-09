import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { createSubscription, listSubscriptions } from "@/lib/subscriptions";

export const GET = route({ user: true, scopes: ["read"] }, { query: schemas.subscriptionQuery }, async ({ query }) => ({
  items: await listSubscriptions(query),
  nextCursor: null,
}));
export const POST = route({ user: true }, { body: schemas.subscriptionInput }, ({ body }) => createSubscription(body));
