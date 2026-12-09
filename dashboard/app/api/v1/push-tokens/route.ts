import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { registerPushToken } from "@/lib/push";

/** The iOS app registers its Expo push token after sign-in. */
export const POST = route({ user: true }, { body: schemas.pushTokenInput }, ({ body }) => registerPushToken(body));
