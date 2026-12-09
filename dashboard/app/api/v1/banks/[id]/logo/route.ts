import { route } from "@/lib/api";
import { setBankLogo } from "@/lib/banks";
import { logoFromForm } from "@/lib/logos";

/** multipart/form-data with a "file" field: PNG, SVG, JPEG or WebP, up to 512 KB. */
export const POST = route<never, never, { id: string }>({ user: true }, {}, async ({ req, params }) =>
  setBankLogo(params.id, await logoFromForm(await req.formData().catch(() => null))),
);
