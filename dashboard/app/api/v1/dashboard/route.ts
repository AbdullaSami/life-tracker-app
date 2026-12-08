import { route } from "@/lib/api";
import { getDashboard } from "@/lib/dashboard";

/** Overview (web) and Home (iPhone): safe to spend, money, waiting items, today, tasks, learning, savings. */
export const GET = route({ user: true, scopes: ["read"] }, {}, () => getDashboard());
