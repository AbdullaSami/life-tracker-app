import { route } from "@/lib/api";
import { listPayments } from "@/lib/subscriptions";

export const GET = route<never, never, { id: string }>({ user: true, scopes: ["read"] }, {}, async ({ params }) => ({
  items: await listPayments(params.id),
  nextCursor: null,
}));
