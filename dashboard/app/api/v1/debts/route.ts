import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { createDebt, listDebts } from "@/lib/money";

/** I owe: money you borrowed, still to pay back (per loan and per person), and loans already closed. */
export const GET = route({ user: true, scopes: ["read"] }, {}, () => listDebts());
/** You borrowed money: from whom, how much and into which account (never income or saved). */
export const POST = route<typeof schemas.debtInput>({ user: true }, { body: schemas.debtInput }, ({ body }) => createDebt(body, "app"));
