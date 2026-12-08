import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { createBank, listBanks } from "@/lib/banks";

export const GET = route({ user: true, scopes: ["read"] }, {}, async () => ({ items: await listBanks(), nextCursor: null }));
export const POST = route({ user: true }, { body: schemas.bankInput }, ({ body }) => createBank(body));
