import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { ingestSms } from "@/lib/sms/pipeline";

/**
 * The "Bank SMS" Shortcut: { "sender": "CIB", "body": "...", "receivedAt"?: ISO } with header X-Api-Key
 * (scope ingest:sms). Answers { id, status: parsed | needs_review | ignored | duplicate, transactionId }.
 */
export const POST = route({ user: true, scopes: ["ingest:sms"] }, { body: schemas.smsIngestInput }, ({ body }) => ingestSms(body));
