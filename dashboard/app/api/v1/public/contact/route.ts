import { NextResponse } from "next/server";
import { schemas } from "@life/domain";
import { badRequest, errorResponse, HttpError } from "@/lib/api";
import { siteForOrigin, submitContact } from "@/lib/messages";

/**
 * Portfolio contact form: POST JSON from the browser on one of your sites (Settings > Contact form
 * sites). Cross-origin, so it answers CORS for those sites only. No sign-in.
 *   { name, email, company?, projectType?, budget?, message, page?, turnstileToken, website: "" }
 */

function cors(res: Response, origin: string): Response {
  res.headers.set("Access-Control-Allow-Origin", origin);
  res.headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.headers.set("Access-Control-Allow-Headers", "Content-Type");
  res.headers.set("Access-Control-Max-Age", "86400");
  res.headers.append("Vary", "Origin");
  return res;
}

const clientIp = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || null;

export async function OPTIONS(req: Request): Promise<Response> {
  const origin = req.headers.get("origin");
  const site = await siteForOrigin(origin).catch(() => null);
  if (!site || !origin) return new Response(null, { status: 403 });
  return cors(new Response(null, { status: 204 }), origin);
}

export async function POST(req: Request): Promise<Response> {
  const origin = req.headers.get("origin");
  let site: Awaited<ReturnType<typeof siteForOrigin>> = null;
  try {
    site = await siteForOrigin(origin);
    if (!site) throw new HttpError(403, "unknown_site", "This site may not send messages here. Add it in Settings > Contact form sites.");
    const raw = await req.json().catch(() => {
      throw badRequest("The request body must be JSON");
    });
    const body = schemas.contactInput.parse(raw);
    return cors(NextResponse.json(await submitContact(body, site, clientIp(req)), { status: 201 }), origin!);
  } catch (err) {
    const res = errorResponse(err);
    return site && origin ? cors(res, origin) : res;
  }
}
