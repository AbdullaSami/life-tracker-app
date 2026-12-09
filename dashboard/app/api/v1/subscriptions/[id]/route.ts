import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { deleteSubscription, getSubscription, updateSubscription } from "@/lib/subscriptions";

type P = { id: string };

export const GET = route<never, never, P>({ user: true, scopes: ["read"] }, {}, ({ params }) => getSubscription(params.id));
export const PATCH = route<typeof schemas.subscriptionPatch, never, P>({ user: true }, { body: schemas.subscriptionPatch }, ({ params, body }) =>
  updateSubscription(params.id, body),
);
export const DELETE = route<never, never, P>({ user: true }, {}, ({ params }) => deleteSubscription(params.id));
