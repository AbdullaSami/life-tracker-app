import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { budgetAlertsFor, createTransaction, listTransactions } from "@/lib/money";

export const GET = route({ user: true, scopes: ["read"] }, { query: schemas.transactionQuery }, ({ query }) => listTransactions(query));

export const POST = route({ user: true, scopes: ["transactions:write"] }, { body: schemas.transactionInput }, async ({ body, caller }) => {
  const tx = await createTransaction(body, caller.kind === "apiKey" ? "shortcut" : "manual", { by: caller.kind === "apiKey" ? "shortcut" : "app" });
  await budgetAlertsFor(tx);
  return tx;
});
