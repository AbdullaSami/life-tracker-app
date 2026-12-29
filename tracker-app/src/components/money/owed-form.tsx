import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { ActionSheetIOS, Alert } from '@/lib/dialogs';
import { expenseLabel, formatDayMonth, formatMoney, owedShortMinor, owedText, parseAmountToMinor, todayIn, type Account, type OwedClosure, type OwedItem, type Transaction } from '@life/domain';
import { Button, Field, Input, Panel, Row, Segmented, Text } from '@/components/ui';
import { useAccounts, useCloseOwed, useLinkOwedPayback, usePayBackOwed, usePaybackCandidates, useRemoveOwed, useSetOwed, useSettleableExpenses, useUnlinkOwedPayback } from '@/lib/money';
import { defaultPart, RecordedMoneyFields } from './recorded-money';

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
  const payBack = usePayBackOwed();
  const linkMut = useLinkOwedPayback();
  const unlinkMut = useUnlinkOwedPayback();
  const accounts = (useAccounts().data ?? []).filter((a) => !a.archived);
  const pending = set.isPending || close.isPending || remove.isPending || payBack.isPending || linkMut.isPending || unlinkMut.isPending;
  const marked = !!item?.status;
  // Recording money that came back: settle (Mark settled) also closes what's left, else only adds the money
  const [payback, setPayback] = useState<{ settle: boolean } | null>(null);
  const short = item ? owedShortMinor(item) : 0;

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

  function confirmUnlink(transactionId: string) {
    if (!item) return;
    Alert.alert('Unlink this money from the expense?', 'It stays recorded in its account, and no longer pays this expense back. To remove it completely, delete it from Money.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Unlink', style: 'destructive', onPress: () => void run(() => unlinkMut.mutateAsync({ expenseId: item.expense.id, transactionId })) },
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
              {item?.paybacks.map((p) => (
                <Row key={p.id} between gap={8}>
                  <View style={{ flex: 1 }}>
                    <Text variant="label" tone="muted">
                      {formatDayMonth(todayIn(undefined, new Date(p.occurredAt)))} · {p.merchant || p.note || 'Pay-back'} {formatMoney(p.amountMinor, p.currency)}
                      {p.totalMinor > p.amountMinor ? ` of ${formatMoney(p.totalMinor, p.currency)}` : ''}
                      {accounts.find((a) => a.id === p.accountId) ? ` · into ${accounts.find((a) => a.id === p.accountId)!.name}` : ''}
                    </Text>
                  </View>
                  <Button variant="ghost" onPress={() => confirmUnlink(p.id)} disabled={pending} accessibilityLabel="Unlink from the expense">
                    Unlink
                  </Button>
                </Row>
              ))}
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
        {marked && payback && item ? (
          <PaybackForm
            item={item}
            accounts={accounts}
            settle={payback.settle}
            pending={pending}
            onCancel={() => setPayback(null)}
            onSave={(input) => void run(() => payBack.mutateAsync({ expenseId: item.expense.id, input: { ...input, settle: payback.settle } }))}
            onLink={(input) => void run(() => linkMut.mutateAsync({ expenseId: item.expense.id, input: { ...input, settle: payback.settle } }))}
            onSettleWithoutMoney={payback.settle ? () => closeAs('settled') : undefined}
          />
        ) : null}
        {marked && !payback && item!.status === 'open' ? (
          <Button block onPress={() => setPayback({ settle: false })} disabled={pending}>
            Money came back
          </Button>
        ) : null}
        {marked && !payback && item!.status === 'open' ? (
          <Row gap={8}>
            <View style={{ flex: 1 }}>
              <Button block onPress={() => setPayback({ settle: true })} disabled={pending}>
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
        {marked && !payback && item!.status === 'settled' && short > 0 ? (
          <Button block onPress={() => setPayback({ settle: false })} disabled={pending}>
            Record money received
          </Button>
        ) : null}
        {marked && !payback && (item!.status === 'settled' || item!.status === 'forgiven') ? (
          <Button block variant={item!.status === 'settled' && short > 0 ? 'ghost' : undefined} onPress={() => closeAs(null)} disabled={pending}>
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

/** How much came back and into which account. Defaults: what is still owed, into your cash. */
function PaybackForm({
  item,
  accounts,
  settle,
  pending,
  onCancel,
  onSave,
  onLink,
  onSettleWithoutMoney,
}: {
  item: OwedItem;
  accounts: Account[];
  settle: boolean;
  pending: boolean;
  onCancel: () => void;
  onSave: (input: { amountMinor: number; accountId: string }) => void;
  onLink: (input: { transactionId: string; amountMinor: number }) => void;
  onSettleWithoutMoney?: () => void;
}) {
  const e = item.expense;
  const short = owedShortMinor(item);
  const [amount, setAmount] = useState(short ? String(short / 100) : '');
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const account = accounts.find((a) => a.id === picked) ?? accounts.find((a) => a.kind === 'cash') ?? accounts[0];
  const [error, setError] = useState<string | null>(null);
  // The money that came back: new money (cash, by hand), or money already recorded (an InstaPay from a bank message)
  const [source, setSource] = useState<'new' | 'recorded'>('new');
  const recorded = usePaybackCandidates(e.id, source === 'recorded');
  const [tx, setTx] = useState<Transaction | null>(null);
  const [part, setPart] = useState('');
  const linking = source === 'recorded';

  function pickAccount() {
    const options = [...accounts.map((a) => a.name), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Into account', options, cancelButtonIndex: accounts.length }, (i) => {
      const a = accounts[i];
      if (a) setPicked(a.id);
    });
  }

  function link() {
    if (!tx) return setError('Pick the money that came back');
    const amountMinor = parseAmountToMinor(part, tx.currency);
    if (!amountMinor) return setError('Enter how much of it paid this back');
    if (amountMinor > tx.amountMinor) return setError(`That's more than the ${formatMoney(tx.amountMinor, tx.currency)} you picked`);
    setError(null);
    onLink({ transactionId: tx.id, amountMinor });
  }

  function save() {
    if (linking) return link();
    const amountMinor = parseAmountToMinor(amount, e.currency);
    if (!amountMinor) return setError('Enter how much came back');
    if (!account) return setError('Pick the account it went into');
    setError(null);
    onSave({ amountMinor, accountId: account.id });
  }

  return (
    <Panel>
      <View style={{ gap: 12 }}>
        <Text variant="bodyMedium">{settle ? 'Settle it: how much came back?' : 'Record money received'}</Text>
        <Segmented
          label="How the money came back"
          value={source}
          onChange={(v) => {
            setSource(v);
            setError(null);
          }}
          options={[
            { value: 'new', label: 'Cash or by hand' },
            { value: 'recorded', label: 'Already recorded' },
          ]}
        />
        {linking ? (
          <>
            <RecordedMoneyFields
              list={recorded.data}
              loading={recorded.isLoading}
              error={recorded.error ? recorded.error.message : null}
              accounts={accounts}
              picked={tx}
              onPick={(x) => {
                setTx(x);
                setPart(defaultPart(x, short, x.currency === e.currency));
              }}
              amount={part}
              onAmount={setPart}
              leftMinor={short}
              currency={e.currency}
              kind="in"
            />
            {settle && short ? (
              <Text variant="label" tone="muted">
                If less than {formatMoney(short, e.currency)} came back, the rest is marked settled.
              </Text>
            ) : null}
          </>
        ) : (
          <>
            <Field label={`Amount (${e.currency})`}>
              <Input value={amount} onChangeText={setAmount} keyboardType="decimal-pad" accessibilityLabel="How much came back" autoFocus />
            </Field>
            {short ? (
              <Text variant="label" tone="muted">
                {formatMoney(short, e.currency)} is still owed.{settle ? ' If less came back, the rest is marked settled.' : ''}
              </Text>
            ) : null}
            <Field label="Into account">
              <Button onPress={pickAccount} disabled={!accounts.length} accessibilityLabel="Into account">
                {account ? account.name : 'Loading accounts…'}
              </Button>
            </Field>
          </>
        )}
        {error ? (
          <Text variant="label" tone="coral" accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        <Button variant="primary" block onPress={save} disabled={pending || (linking ? !tx : !account)}>
          {pending ? 'Saving…' : linking ? 'Link to this expense' : `Add to ${account?.name ?? 'account'}`}
        </Button>
        <Row gap={8}>
          <View style={{ flex: 1 }}>
            <Button block variant="ghost" onPress={onCancel} disabled={pending}>
              Cancel
            </Button>
          </View>
          {onSettleWithoutMoney ? (
            <View style={{ flex: 1 }}>
              <Button block variant="ghost" onPress={onSettleWithoutMoney} disabled={pending}>
                No money to record
              </Button>
            </View>
          ) : null}
        </Row>
      </View>
    </Panel>
  );
}
