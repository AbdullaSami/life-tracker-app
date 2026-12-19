import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { clerkMiddleware } from "@clerk/nextjs/server";

/**
 * Pages need a signed-in user. API routes do their own auth in lib/api.ts
 * (Clerk token, API key or cron secret) and answer 401 as JSON, so they are not redirected here.
 */
const startsWith = (req: NextRequest, prefix: string) => req.nextUrl.pathname === prefix || req.nextUrl.pathname.startsWith(`${prefix}/`);
/** /p/<token>: a client's read-only view of one project and its invoice. The token is the secret. */
const isPublicPage = (req: NextRequest) => startsWith(req, "/sign-in") || startsWith(req, "/p");
const isApi = (req: NextRequest) => startsWith(req, "/api");
/** The web app (tracker-app at /app) signs in on its own screen, like the iPhone app. */
const isWebApp = (req: NextRequest) => startsWith(req, "/app");
/** Sample-data component gallery: open without signing in, in development only. */
const isDevOnlyPublic = (req: NextRequest) => startsWith(req, "/design-system");

const clerk = clerkMiddleware(async (auth, req) => {
  if (isApi(req) || isPublicPage(req)) return;
  await auth.protect();
});

/** Phones get the app (the web build of the iPhone app) instead of the desktop dashboard. */
const isPhone = (req: NextRequest) => /iPhone|iPod|Android.+Mobile/.test(req.headers.get("user-agent") ?? "");

export default function proxy(req: NextRequest, event: NextFetchEvent) {
  if (req.nextUrl.pathname === "/" && isPhone(req)) return NextResponse.redirect(new URL("/app", req.url));
  // Static files of the web app: it signs in on its own screen, the API checks every request.
  if (isWebApp(req)) return NextResponse.next();
  if (process.env.NODE_ENV === "development" && (isDevOnlyPublic(req) || process.env.DEV_SKIP_AUTH === "1")) return NextResponse.next();
  return clerk(req, event);
}

export const config = {
  matcher: [
    // Skip Next.js internals and static files
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
