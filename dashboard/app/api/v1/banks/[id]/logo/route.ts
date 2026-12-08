import { badRequest, route } from "@/lib/api";
import { setBankLogo } from "@/lib/banks";

/** multipart/form-data with a "file" field: PNG, SVG, JPEG or WebP, up to 512 KB. */
export const POST = route<never, never, { id: string }>({ user: true }, {}, async ({ req, params }) => {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw badRequest('Send the image as multipart form data in a "file" field');
  return setBankLogo(params.id, file);
});
