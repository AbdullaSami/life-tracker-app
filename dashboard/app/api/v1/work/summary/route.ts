import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { workMonth } from "@/lib/work";

/** ?month=2026-12: every active job's days, worked and planned counts, leave and a summary line. */
export const GET = route({ user: true, scopes: ["read"] }, { query: schemas.workMonthQuery }, ({ query }) => workMonth(query.month));
