import { route } from "@/lib/api";
import { logoFromForm } from "@/lib/logos";
import { setSubscriptionLogo } from "@/lib/subscriptions";

/** multipart/form-data with a "file" field: PNG, SVG, JPEG or WebP, up to 512 KB. */
export const POST = route<never, never, { id: string }>({ user: true }, {}, async ({ req, params }) =>
  setSubscriptionLogo(params.id, await logoFromForm(await req.formData().catch(() => null))),
);
