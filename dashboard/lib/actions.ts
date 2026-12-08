import "server-only";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { HttpError } from "./api";
import { userCaller } from "./auth";

export type ActionResult<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string; fields?: Record<string, string> };

/**
 * Body of every Server Action: checks the signed-in user (actions are public POST endpoints),
 * runs the service, refreshes the pages, and turns errors into a message the form can show.
 */
export async function runAction<T>(fn: () => Promise<T>, { revalidate = true }: { revalidate?: boolean } = {}): Promise<ActionResult<T>> {
  if (!(await userCaller())) return { ok: false, error: "Your session ended. Sign in again." };
  try {
    const data = await fn();
    if (revalidate) revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (err) {
    unstable_rethrow(err);
    if (err instanceof HttpError) return { ok: false, error: err.message };
    if (err instanceof z.ZodError) {
      const fields = Object.fromEntries(err.issues.map((i) => [i.path.join("."), i.message]));
      return { ok: false, error: "Some fields need a look", fields };
    }
    console.error(err);
    return { ok: false, error: "Something went wrong. Try again." };
  }
}
