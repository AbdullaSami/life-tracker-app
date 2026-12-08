import { route } from "@/lib/api";
import { listReviewInbox } from "@/lib/sms/pipeline";

/** Bank messages no rule could read, newest first, each with a suggested transaction. */
export const GET = route({ user: true, scopes: ["read"] }, {}, () => listReviewInbox());
