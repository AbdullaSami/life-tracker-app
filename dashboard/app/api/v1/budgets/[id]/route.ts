import { route } from "@/lib/api";
import { deleteBudget } from "@/lib/money";

export const DELETE = route<never, never, { id: string }>({ user: true }, {}, ({ params }) => deleteBudget(params.id));
