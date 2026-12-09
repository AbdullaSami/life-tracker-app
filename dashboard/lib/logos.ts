import "server-only";
import { badRequest } from "@/lib/api";
import { env } from "@/lib/env";

const LOGO_TYPES = new Set(["image/png", "image/svg+xml", "image/jpeg", "image/webp"]);
const MAX_LOGO = 512 * 1024;
const MAX_INLINE_LOGO = 64 * 1024;

/**
 * Store a logo (banks, subscriptions) and return its URL. With BLOB_READ_WRITE_TOKEN it goes to
 * Vercel Blob; without it (local development) a small logo is kept inline as a data URL.
 */
export async function storeLogo(folder: "banks" | "subscriptions", id: string, file: File): Promise<string> {
  if (!LOGO_TYPES.has(file.type)) throw badRequest("Upload a PNG, SVG, JPEG or WebP image");
  if (file.size > MAX_LOGO) throw badRequest("Logos must be under 512 KB");
  if (env.BLOB_READ_WRITE_TOKEN()) {
    const { put } = await import("@vercel/blob");
    const ext = file.type === "image/svg+xml" ? "svg" : file.type.split("/")[1];
    const blob = await put(`logos/${folder}/${id}.${ext}`, file, { access: "public", addRandomSuffix: true, contentType: file.type });
    return blob.url;
  }
  if (file.size > MAX_INLINE_LOGO) throw badRequest("Without Vercel Blob set up, logos must be under 64 KB");
  return `data:${file.type};base64,${Buffer.from(await file.arrayBuffer()).toString("base64")}`;
}

/** multipart/form-data with a "file" field. */
export async function logoFromForm(form: FormData | null): Promise<File> {
  const file = form?.get("file");
  if (!(file instanceof File)) throw badRequest('Send the image as multipart form data in a "file" field');
  return file;
}
