"use server";

import type {
  AccountInput,
  AccountPatch,
  ApiKeyInput,
  BankInput,
  BankPatch,
  ContactSiteInput,
  ContactSitePatch,
  NotificationModule,
  ParserRuleAction,
  ParserRuleInput,
  ParserRulePatch,
} from "@life/domain";
import { runAction } from "@/lib/actions";
import { badRequest } from "@/lib/api";
import { createApiKey, revokeApiKey } from "@/lib/api-keys";
import { createBank, deleteBank, setBankLogo, updateBank } from "@/lib/banks";
import { createContactSite, deleteContactSite, updateContactSite } from "@/lib/messages";
import { createAccount, deleteAccount, refreshRates, setRate, updateAccount } from "@/lib/money";
import { updateSettings } from "@/lib/settings";
import { createRule, deleteRule, previewRule, updateRule } from "@/lib/sms/rules";
import { reparseWaiting } from "@/lib/sms/pipeline";

/** New bank, optionally with its first account. */
export async function createBankAction(bank: BankInput, firstAccount: Omit<AccountInput, "bankId"> | null) {
  return runAction(async () => {
    const created = await createBank(bank);
    if (firstAccount) await createAccount({ ...firstAccount, bankId: created.id });
    return created;
  });
}

export async function updateBankAction(id: string, patch: BankPatch) {
  return runAction(() => updateBank(id, patch));
}

export async function deleteBankAction(id: string) {
  return runAction(() => deleteBank(id));
}

export async function uploadBankLogoAction(id: string, form: FormData) {
  return runAction(async () => {
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw badRequest("Choose an image");
    return setBankLogo(id, file);
  });
}

export async function saveAccountAction(id: string | null, input: AccountInput | AccountPatch) {
  return runAction(() => (id ? updateAccount(id, input) : createAccount(input as AccountInput)));
}

export async function deleteAccountAction(id: string) {
  return runAction(() => deleteAccount(id));
}

export async function saveRuleAction(id: string | null, input: ParserRuleInput | ParserRulePatch, rerun: boolean) {
  return runAction(async () => {
    const rule = id ? await updateRule(id, input) : await createRule(input as ParserRuleInput);
    const rerunResult = rerun ? await reparseWaiting() : null;
    return { rule, rerun: rerunResult };
  });
}

export async function deleteRuleAction(id: string) {
  return runAction(() => deleteRule(id));
}

export async function previewRuleAction(input: { pattern: string; sample: string; bankId?: string; action: ParserRuleAction }) {
  return runAction(() => previewRule(input), { revalidate: false });
}

export async function saveContactSiteAction(id: string | null, input: ContactSiteInput | ContactSitePatch) {
  return runAction(() => (id ? updateContactSite(id, input) : createContactSite(input as ContactSiteInput)));
}

export async function deleteContactSiteAction(id: string) {
  return runAction(() => deleteContactSite(id));
}

// ---------- Settings page ----------

/** The secret comes back here once; the page shows it until you close the drawer. Not revalidated: the list refreshes on close. */
export async function createApiKeyAction(input: ApiKeyInput) {
  return runAction(() => createApiKey(input), { revalidate: false });
}

export async function revokeApiKeyAction(id: string) {
  return runAction(() => revokeApiKey(id));
}

export async function setNotificationAction(module: NotificationModule, on: boolean) {
  return runAction(() => updateSettings({ notifications: { [module]: on } }));
}

export async function setStudyGoalAction(minutes: number) {
  return runAction(() => updateSettings({ studyGoalMinutesPerWeek: minutes }));
}

export async function refreshRatesAction() {
  return runAction(() => refreshRates());
}

export async function setRateAction(currency: string, rateToBase: number) {
  return runAction(() => setRate(currency, { rateToBase }));
}
