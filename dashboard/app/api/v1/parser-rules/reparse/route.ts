import { route } from "@/lib/api";
import { reparseWaiting } from "@/lib/sms/pipeline";

/** Run the rules again over every message waiting in the review inbox. */
export const POST = route({ user: true }, {}, () => reparseWaiting());
