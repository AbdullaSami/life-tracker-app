"use server";

import type { DuplicateCheck, TransactionInput, TransactionPatch } from "@life/domain";
import { runAction } from "@/lib/actions";
import {
  budgetAlertsFor,
  checkReconcile,
  createTransaction,
  deleteTransaction,
  dismissDuplicatePair,
  findDuplicates,
  listTransactionHistory,
  recordReconcile,
  undoTransactionChange,
  updateTransaction,
} from "@/lib/money";
import type { CategoryInput, CategoryPatch, DebtInput, DebtLinkInput, DebtMoveInput, DebtPatch, OwedClosure, OwedInput, OwedLinkInput, OwedPaybackInput, SavingsGoalInput, SplitInput, SavingsGoalPatch } from "@life/domain";
import { borrowMore, closeOwed, createCategory, createDebt, linkOwedPayback, linkRepayment, paybackCandidates, removeDebt, repayDebt, repaymentCandidates, unlinkOwedPayback, unlinkRepayment, updateDebt, createSavingsGoal, deleteCategory, deleteSavingsGoal, recordOwedPayback, removeOwed, setBudget, setOwed, setSplit, updateCategory, updateSavingsGoal } from "@/lib/money";
import { updateSettings } from "@/lib/settings";

export async function saveTransactionAction(id: string | null, input: TransactionInput & TransactionPatch) {
  return runAction(async () => {
    if (id) return updateTransaction(id, input, "dashboard");
    const tx = await createTransaction(input, "manual", { by: "dashboard" });
    await budgetAlertsFor(tx);
    return tx;
  });
}

export async function deleteTransactionAction(id: string) {
  return runAction(() => deleteTransaction(id, "dashboard"));
}

/** Before saving: transactions that look like the same money. Reads only, so no page refresh. */
export async function checkDuplicatesAction(check: DuplicateCheck) {
  return runAction(() => findDuplicates(check), { revalidate: false });
}

export async function transactionHistoryAction(id: string) {
  return runAction(() => listTransactionHistory(id), { revalidate: false });
}

export async function undoChangeAction(changeId: string) {
  return runAction(() => undoTransactionChange(changeId, "dashboard"));
}

export async function dismissDuplicateAction(a: string, b: string) {
  return runAction(() => dismissDuplicatePair({ a, b }));
}

/** Cash check: the gap between the balance and what you counted, with likely causes. Reads only. */
export async function checkReconcileAction(accountId: string, countedMinor: number) {
  return runAction(() => checkReconcile(accountId, { countedMinor }), { revalidate: false });
}

/** Record a balance adjustment so the balance equals what you counted. */
export async function reconcileAction(accountId: string, countedMinor: number, note: string | null) {
  return runAction(() => recordReconcile(accountId, { countedMinor, note }, "dashboard"));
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

export async function setOwedAction(expenseId: string, input: OwedInput) {
  return runAction(() => setOwed(expenseId, input));
}

export async function setSplitAction(expenseId: string, input: SplitInput) {
  return runAction(() => setSplit(expenseId, input));
}

export async function closeOwedAction(expenseId: string, closed: OwedClosure | null) {
  return runAction(() => closeOwed(expenseId, { closed }));
}

export async function recordOwedPaybackAction(expenseId: string, input: OwedPaybackInput) {
  return runAction(() => recordOwedPayback(expenseId, input, "dashboard"));
}

export async function removeOwedAction(expenseId: string) {
  return runAction(() => removeOwed(expenseId));
}

export async function createDebtAction(input: DebtInput) {
  return runAction(() => createDebt(input, "dashboard"));
}

export async function updateDebtAction(id: string, input: DebtPatch) {
  return runAction(() => updateDebt(id, input));
}

export async function borrowMoreAction(id: string, input: DebtMoveInput) {
  return runAction(() => borrowMore(id, input, "dashboard"));
}

export async function repayDebtAction(id: string, input: DebtMoveInput) {
  return runAction(() => repayDebt(id, input, "dashboard"));
}

export async function removeDebtAction(id: string) {
  return runAction(() => removeDebt(id, "dashboard"));
}

export async function repaymentCandidatesAction(id: string) {
  return runAction(() => repaymentCandidates(id), { revalidate: false });
}

export async function linkRepaymentAction(id: string, input: DebtLinkInput) {
  return runAction(() => linkRepayment(id, input, "dashboard"));
}

export async function unlinkRepaymentAction(id: string, transactionId: string) {
  return runAction(() => unlinkRepayment(id, transactionId, "dashboard"));
}

export async function paybackCandidatesAction(expenseId: string) {
  return runAction(() => paybackCandidates(expenseId), { revalidate: false });
}

export async function linkOwedPaybackAction(expenseId: string, input: OwedLinkInput) {
  return runAction(() => linkOwedPayback(expenseId, input, "dashboard"));
}

export async function unlinkOwedPaybackAction(expenseId: string, transactionId: string) {
  return runAction(() => unlinkOwedPayback(expenseId, transactionId, "dashboard"));
}
