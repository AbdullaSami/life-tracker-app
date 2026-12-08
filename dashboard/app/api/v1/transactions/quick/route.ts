import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { createQuickExpense } from "@/lib/money";

/** Apple Shortcut "Log cash expense": { "amount": "65", "note": "Lunch" } with an API key (scope transactions:write). */
export const POST = route({ user: true, scopes: ["transactions:write"] }, { body: schemas.quickExpenseInput }, ({ body }) => createQuickExpense(body));
