"use server";

import type { MarkPaidInput, SubscriptionInput, SubscriptionPatch } from "@life/domain";
import { badRequest } from "@/lib/api";
import { runAction } from "@/lib/actions";
import { createSubscription, deleteSubscription, listPayments, markPaid, setSubscriptionLogo, undoPayment, updateSubscription } from "@/lib/subscriptions";

export async function saveSubscriptionAction(id: string | null, input: SubscriptionInput | SubscriptionPatch) {
  return runAction(() => (id ? updateSubscription(id, input) : createSubscription(input as SubscriptionInput)));
}

export async function deleteSubscriptionAction(id: string) {
  return runAction(() => deleteSubscription(id));
}

export async function markPaidAction(id: string, input: MarkPaidInput) {
  return runAction(() => markPaid(id, input));
}

export async function undoPaymentAction(id: string, paymentId: string) {
  return runAction(() => undoPayment(id, paymentId));
}

export async function paymentsAction(id: string) {
  return runAction(() => listPayments(id), { revalidate: false });
}

export async function uploadSubscriptionLogoAction(id: string, form: FormData) {
  return runAction(async () => {
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw badRequest("Choose an image");
    return setSubscriptionLogo(id, file);
  });
}
