import { route } from "@/lib/api";
import { safeToSpend } from "@/lib/money";

/** Safe to spend today and the month strip. */
export const GET = route({ user: true, scopes: ["read"] }, {}, () => safeToSpend());
