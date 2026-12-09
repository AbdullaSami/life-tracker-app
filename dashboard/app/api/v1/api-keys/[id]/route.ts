import { route } from "@/lib/api";
import { revokeApiKey } from "@/lib/api-keys";

/** Revoke: the key stops working at once. */
export const DELETE = route<never, never, { id: string }>({ user: true }, {}, async ({ params }) => {
  await revokeApiKey(params.id);
});
