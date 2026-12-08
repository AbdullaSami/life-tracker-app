import { z } from "zod";
import { parserRuleActions } from "@life/domain";
import { route } from "@/lib/api";
import { previewRule } from "@/lib/sms/rules";

/** What a pattern would do with a sample SMS: groups, account, category, summary. */
export const POST = route(
  { user: true },
  { body: z.object({ pattern: z.string().min(1).max(1000), sample: z.string().min(1).max(2000), bankId: z.uuid().optional(), action: z.enum(parserRuleActions) }) },
  ({ body }) => previewRule(body),
);
