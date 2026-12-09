import { route } from "@/lib/api";
import { webPushPublicKey } from "@/lib/push";

/** The VAPID public key the web app subscribes to push with; null when web push is not set up. */
export const GET = route({ user: true }, {}, async () => ({ publicKey: webPushPublicKey() }));
