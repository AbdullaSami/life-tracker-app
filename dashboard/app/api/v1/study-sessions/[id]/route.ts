import { route } from "@/lib/api";
import { deleteStudySession } from "@/lib/learning";

export const DELETE = route<never, never, { id: string }>({ user: true }, {}, ({ params }) => deleteStudySession(params.id));
