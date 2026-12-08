import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { createAccount, listAccounts } from "@/lib/money";

export const GET = route({ user: true, scopes: ["read"] }, {}, async () => ({ items: await listAccounts(), nextCursor: null }));
export const POST = route({ user: true }, { body: schemas.accountInput }, ({ body }) => createAccount(body));
