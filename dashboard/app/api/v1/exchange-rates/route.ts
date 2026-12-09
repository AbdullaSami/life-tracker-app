import { route } from "@/lib/api";
import { listRates } from "@/lib/money";

/** The latest rate to EGP for each supported currency. */
export const GET = route({ user: true, scopes: ["read"] }, {}, async () => ({ items: await listRates(), nextCursor: null }));
