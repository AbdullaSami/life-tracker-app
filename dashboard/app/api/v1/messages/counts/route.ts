import { route } from "@/lib/api";
import { messageCounts } from "@/lib/messages";

/** { new, spamThisMonth } */
export const GET = route({ user: true, scopes: ["read"] }, {}, () => messageCounts());
