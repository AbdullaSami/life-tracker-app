import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { deleteCategory, updateCategory } from "@/lib/money";

type P = { id: string };

export const PATCH = route<typeof schemas.categoryPatch, never, P>({ user: true }, { body: schemas.categoryPatch }, ({ params, body }) => updateCategory(params.id, body));
/** Deletes an unused category; one in use is archived instead ({ archived: true }). */
export const DELETE = route<never, never, P>({ user: true }, {}, ({ params }) => deleteCategory(params.id));
