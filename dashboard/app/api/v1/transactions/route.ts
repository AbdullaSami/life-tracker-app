import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { createTransaction, listTransactions } from "@/lib/money";

export const GET = route({ user: true, scopes: ["read"] }, { query: schemas.transactionQuery }, ({ query }) => listTransactions(query));

export const POST = route({ user: true, scopes: ["transactions:write"] }, { body: schemas.transactionInput }, ({ body, caller }) =>
  createTransaction(body, caller.kind === "apiKey" ? "shortcut" : "manual"),
);
