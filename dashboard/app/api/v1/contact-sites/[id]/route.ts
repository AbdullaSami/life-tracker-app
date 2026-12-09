import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { deleteContactSite, updateContactSite } from "@/lib/messages";

type P = { id: string };

export const PATCH = route<typeof schemas.contactSitePatch, never, P>({ user: true }, { body: schemas.contactSitePatch }, ({ params, body }) =>
  updateContactSite(params.id, body),
);
export const DELETE = route<never, never, P>({ user: true }, {}, ({ params }) => deleteContactSite(params.id));
