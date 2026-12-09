import { z } from "zod";
import { route } from "@/lib/api";
import { subscriptionsOverview } from "@/lib/subscriptions";

const query = z.object({ days: z.coerce.number().int().min(1).max(366).default(30) });

/** Monthly and yearly cost, the next `days` days of due dates, and payments this month. */
export const GET = route({ user: true, scopes: ["read"] }, { query }, ({ query }) => subscriptionsOverview(query.days));
