"use server";

import type { TransactionInput, TransactionPatch } from "@life/domain";
import { runAction } from "@/lib/actions";
import { budgetAlertsFor, createTransaction, deleteTransaction, updateTransaction } from "@/lib/money";
import type { CategoryInput, CategoryPatch, SavingsGoalInput, SavingsGoalPatch } from "@life/domain";
import { createCategory, createSavingsGoal, deleteCategory, deleteSavingsGoal, setBudget, updateCategory, updateSavingsGoal } from "@/lib/money";
import { updateSettings } from "@/lib/settings";

export async function saveTransactionAction(id: string | null, input: TransactionInput & TransactionPatch) {
  return runAction(async () => {
    if (id) return updateTransaction(id, input);
    const tx = await createTransaction(input);
    await budgetAlertsFor(tx);
    return tx;
  });
}

export async function deleteTransactionAction(id: string) {
  return runAction(() => deleteTransaction(id));
}


export async function setBudgetAction(month: string, categoryId: string | null, amountMinor: number) {
  return runAction(() => setBudget({ month, categoryId, amountMinor }));
}

export async function saveCategoryAction(id: string | null, input: CategoryInput | CategoryPatch) {
  return runAction(() => (id ? updateCategory(id, input) : createCategory(input as CategoryInput)));
}

export async function deleteCategoryAction(id: string) {
  return runAction(() => deleteCategory(id));
}

export async function setExpectedIncomeAction(expectedMonthlyIncomeMinor: number) {
  return runAction(() => updateSettings({ expectedMonthlyIncomeMinor }));
}

export async function saveSavingsGoalAction(id: string | null, input: SavingsGoalInput | SavingsGoalPatch) {  return runAction(() => (id ? updateSavingsGoal(id, input) : createSavingsGoal(input as SavingsGoalInput)));
}

export async function deleteSavingsGoalAction(id: string) {
  return runAction(() => deleteSavingsGoal(id));
}
