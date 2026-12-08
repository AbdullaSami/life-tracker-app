import "server-only";
import { NextResponse, connection } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import type { ApiKeyScope } from "@life/domain";
import { apiKeyCaller, isCron, userCaller, type Caller } from "./auth";

/**
 * Wrapper for every /api/v1 route handler:
 *  - authenticates the caller (Clerk user, API key with a scope, Vercel Cron, or public)
 *  - validates the JSON body and query string with Zod schemas from @life/domain
 *  - turns errors into { error: { code, message, issues? } } with the right status
 */

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const notFound = (what = "Item") => new HttpError(404, "not_found", `${what} not found`);
export const badRequest = (message: string) => new HttpError(400, "bad_request", message);

type Access =
  /** Signed-in user; API keys holding one of `scopes` are also accepted. */
  | { user: true; scopes?: ApiKeyScope[] }
  | { cron: true }
  | { public: true };

type Ctx<B, Q, P> = { req: Request; caller: Caller; body: B; query: Q; params: P };

export function route<
  B extends z.ZodType = z.ZodUndefined,
  Q extends z.ZodType = z.ZodUndefined,
  P extends Record<string, string> = Record<string, string>,
>(
  access: Access,
  schemas: { body?: B; query?: Q },
  handler: (ctx: Ctx<z.output<B>, z.output<Q>, P>) => Promise<unknown>,
) {
  return async (req: Request, context: { params: Promise<P> }): Promise<Response> => {
    try {
      // API responses depend on the caller and the database: never prerender them at build time.
      if (!("public" in access)) await connection();
      const caller = await authenticate(req, access);

      let body: unknown = undefined;
      if (schemas.body) {
        const raw = await req.json().catch(() => {
          throw badRequest("The request body must be JSON");
        });
        body = schemas.body.parse(raw);
      }

      let query: unknown = undefined;
      if (schemas.query) {
        query = schemas.query.parse(Object.fromEntries(new URL(req.url).searchParams));
      }

      const params = context?.params ? await context.params : ({} as P);
      const result = await handler({ req, caller, body: body as z.output<B>, query: query as z.output<Q>, params });

      if (result instanceof Response) return result;
      if (result === undefined) return new Response(null, { status: 204 });
      return NextResponse.json(result, { status: req.method === "POST" ? 201 : 200 });
    } catch (err) {
      unstable_rethrow(err); // let Next.js handle its own control-flow errors (prerender bail-out, redirects)
      return errorResponse(err);
    }
  };
}

async function authenticate(req: Request, access: Access): Promise<Caller> {
  if ("public" in access) return { kind: "public" };
  if ("cron" in access) {
    if (isCron(req)) return { kind: "cron" };
    throw new HttpError(401, "unauthorized", "Cron secret missing or wrong");
  }
  const user = await userCaller();
  if (user) return user;
  if (access.scopes?.length) {
    const key = await apiKeyCaller(req);
    if (key?.kind === "apiKey") {
      if (access.scopes.some((s) => key.scopes.includes(s))) return key;
      throw new HttpError(403, "forbidden", `This API key needs one of: ${access.scopes.join(", ")}`);
    }
  }
  throw new HttpError(401, "unauthorized", "Sign in or send a valid API key");
}

export function errorResponse(err: unknown): Response {
  if (err instanceof HttpError) {
    return NextResponse.json({ error: { code: err.code, message: err.message } }, { status: err.status });
  }
  if (err instanceof z.ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "invalid",
          message: "Some fields are not valid",
          issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        },
      },
      { status: 400 },
    );
  }
  console.error(err);
  return NextResponse.json({ error: { code: "server_error", message: "Something went wrong" } }, { status: 500 });
}
