import { route } from "@/lib/api";
import { unregisterPushToken } from "@/lib/push";

export const DELETE = route<never, never, { token: string }>({ user: true }, {}, ({ params }) => unregisterPushToken(decodeURIComponent(params.token)));
