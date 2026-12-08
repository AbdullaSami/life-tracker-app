import "server-only";
import { currentUser } from "@clerk/nextjs/server";
import { devSkipAuth } from "./auth";

/** Your first name for the greeting, or null (no Clerk session, e.g. DEV_SKIP_AUTH). */
export async function firstName(): Promise<string | null> {
  if (devSkipAuth()) return null;
  try {
    return (await currentUser())?.firstName ?? null;
  } catch {
    return null;
  }
}
