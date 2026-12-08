import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { createCategory, listCategories } from "@/lib/money";

export const GET = route({ user: true, scopes: ["read"] }, {}, async () => ({ items: await listCategories(), nextCursor: null }));
export const POST = route({ user: true }, { body: schemas.categoryInput }, ({ body }) => createCategory(body));
