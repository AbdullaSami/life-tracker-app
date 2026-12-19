import { route } from "@/lib/api";
import { shareProject, unshareProject } from "@/lib/share";

type P = { id: string };

/** Turn on the client's read-only link, or replace it with a new one. The project comes back with `shareToken`: the link is /p/<shareToken>. */
export const POST = route<never, never, P>({ user: true }, {}, ({ params }) => shareProject(params.id));
/** Turn the link off. */
export const DELETE = route<never, never, P>({ user: true }, {}, ({ params }) => unshareProject(params.id));
