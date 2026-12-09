import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { createContactSite, listContactSites } from "@/lib/messages";

export const GET = route({ user: true, scopes: ["read"] }, {}, async () => ({ items: await listContactSites(), nextCursor: null }));
export const POST = route({ user: true }, { body: schemas.contactSiteInput }, ({ body }) => createContactSite(body));
