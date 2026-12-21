import { route } from "@/lib/api";
import { agentContext } from "@/lib/agent";

/** What an agent needs to plan: today, open tasks (daily and project), projects with milestones and open payments, your accounts' names. */
export const GET = route({ user: true, scopes: ["tasks:write", "projects:write", "read"] }, {}, ({ caller }) => agentContext(caller.kind === "apiKey" ? caller.scopes : undefined));
