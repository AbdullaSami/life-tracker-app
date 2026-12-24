import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { ActionSheetIOS, Alert } from '@/lib/dialogs';
import { expenseLabel, formatMoney, owedText, parseAmountToMinor, type OwedClosure, type OwedItem, type Transaction } from '@life/domain';
import { Button, Field, Input, Panel, Row, Text } from '@/components/ui';
import { useCloseOwed, useRemoveOwed, useSetOwed, useSettleableExpenses } from '@/lib/money';

const title = (e: Pick<Transaction, 'merchant' | 'note'>) => e.merchant || e.note || 'Expense';

/** Who owes you for an expense and how much of it; settle, forgive, open again or remove. No item: pick the expense first. */
export function OwedForm({ item }: { item?: OwedItem }) {
  const expenses = useSettleableExpenses(undefined, !item);
  const [picked, setPicked] = useState<Transaction | undefined>(undefined);
  const expense = item?.expense ?? picked;
  const [owedBy, setOwedBy] = useState(item?.owedBy ?? '');
  const [amount, setAmount] = useState(item?.owedMinor ? String(item.owedMinor / 100) : '');
  const [error, setError] = useState<string | null>(null);
  const set = useSetOwed();
  const close = useCloseOwed();
  const remove = useRemoveOwed();
  const pending = set.isPending || close.isPending || remove.isPending;
  const marked = !!item?.status;

  function pickExpense() {
    const list = expenses.data ?? [];
    const options = [...list.map((e) => expenseLabel(e)), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Expense', options, cancelButtonIndex: list.length }, (i) => {
      const e = list[i];
      if (e) setPicked(e);
    });
  }

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    }
  }

  function save() {
    if (!expense) return setError('Pick the expense');
    if (!owedBy.trim()) return setError('Say who owes you');
    const amountMinor = parseAmountToMinor(amount || String(expense.amountMinor / 100), expense.currency);
    if (!amountMinor) return setError('Enter how much is owed');
    void run(() => set.mutateAsync({ expenseId: expense.id, input: { owedBy: owedBy.trim(), amountMinor } }));
  }

  const closeAs = (closed: OwedClosure | null) => expense && void run(() => close.mutateAsync({ expenseId: expense.id, closed }));

  function confirmRemove() {
    if (!expense) return;
    Alert.alert('Nobody owes you for this?', 'The expense and what came back stay as they are.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Not owed', style: 'destructive', onPress: () => void run(() => remove.mutateAsync(expense.id)) },
    ]);
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
        <Text variant="section">{marked ? 'Owed to me' : 'Someone owes me'}</Text>
        {expense ? (
          <Panel>
            <View style={{ gap: 4 }}>
              <Text variant="bodyMedium">{title(expense)}</Text>
              <Text variant="label" tone="muted">
                {expenseLabel(expense)}
              </Text>
              {item && item.paidBackMinor > 0 ? (
                <Text variant="label" tone="muted">
                  {owedText({ ...item, currency: expense.currency })}
                  {item.paybacks.length ? ` · from ${item.paybacks.map((p) => p.merchant || 'someone').join(', ')}` : ''}
                </Text>
              ) : null}
            </View>
            {!item ? (
              <Button size="sm" variant="ghost" onPress={pickExpense}>
                Pick another expense
              </Button>
            ) : null}
          </Panel>
        ) : (
          <Button block onPress={pickExpense} disabled={!expenses.data}>
            {expenses.data ? 'Pick the expense' : 'Loading expenses…'}
          </Button>
        )}
        <Field label="Who owes you">
          <Input value={owedBy} onChangeText={setOwedBy} placeholder="Islam, Ahmed, Omar" accessibilityLabel="Who owes you" autoFocus={!!item} />
        </Field>
        <Field label={`How much they owe${expense ? ` (${expense.currency})` : ''}`}>
          <Input
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder={expense ? `${expense.amountMinor / 100} (the whole expense)` : undefined}
            accessibilityLabel="How much they owe"
          />
        </Field>
        {error ? (
          <Text variant="label" tone="coral" accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        <Button variant="primary" block onPress={save} disabled={pending}>
          {pending ? 'Saving…' : 'Save'}
        </Button>
        {marked && item!.status === 'open' ? (
          <Row gap={8}>
            <View style={{ flex: 1 }}>
              <Button block onPress={() => closeAs('settled')} disabled={pending}>
                Mark settled
              </Button>
            </View>
            <View style={{ flex: 1 }}>
              <Button block variant="ghost" onPress={() => closeAs('forgiven')} disabled={pending}>
                Forgive
              </Button>
            </View>
          </Row>
        ) : null}
        {marked && (item!.status === 'settled' || item!.status === 'forgiven') ? (
          <Button block onPress={() => closeAs(null)} disabled={pending}>
            Open again
          </Button>
        ) : null}
        {marked ? (
          <Button variant="danger" block onPress={confirmRemove} disabled={pending}>
            Not owed
          </Button>
        ) : null}
        {expense && !marked ? (
          <Text variant="label" tone="muted">
            Money that comes back is income in a category that settles expenses, pointed at this expense. Full amount: {formatMoney(expense.amountMinor, expense.currency)}.
          </Text>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
