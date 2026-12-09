import { route } from "@/lib/api";
import { learningSummary } from "@/lib/learning";

/** Courses done, time this week against the goal, hours left, the course you are on. */
export const GET = route({ user: true, scopes: ["read"] }, {}, () => learningSummary());
