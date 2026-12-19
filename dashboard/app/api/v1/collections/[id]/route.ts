import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { deleteCollection, updateCollection } from "@/lib/collections";

type P = { id: string };

export const PATCH = route<typeof schemas.collectionPatch, never, P>({ user: true }, { body: schemas.collectionPatch }, ({ params, body }) => updateCollection(params.id, body));
/** A collected payment stays in your money records: only the plan goes. */
export const DELETE = route<never, never, P>({ user: true }, {}, ({ params }) => deleteCollection(params.id));
