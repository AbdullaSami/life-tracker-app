"use server";

import type { ReviewAction } from "@life/domain";
import { runAction } from "@/lib/actions";
import { resolveReview } from "@/lib/sms/pipeline";

export async function resolveReviewAction(id: string, action: ReviewAction) {
  return runAction(() => resolveReview(id, action));
}
