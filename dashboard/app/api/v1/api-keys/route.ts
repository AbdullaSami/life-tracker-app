import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { createApiKey, listApiKeys } from "@/lib/api-keys";

/** Signed-in user only: an API key cannot list or make keys. */
export const GET = route({ user: true }, {}, async () => ({ items: await listApiKeys(), nextCursor: null }));
/** The secret is in this response only. */
export const POST = route({ user: true }, { body: schemas.apiKeyInput }, ({ body }) => createApiKey(body));
