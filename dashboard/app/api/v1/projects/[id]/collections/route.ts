import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { createCollection, listCollections } from "@/lib/collections";

type P = { id: string };

/** The project's payments: planned and collected. */
export const GET = route<never, never, P>({ user: true, scopes: ["read"] }, {}, async ({ params }) => ({ items: await listCollections({ projectId: params.id }), nextCursor: null }));
export const POST = route<typeof schemas.collectionInput, never, P>({ user: true }, { body: schemas.collectionInput }, ({ params, body }) => createCollection(params.id, body));
