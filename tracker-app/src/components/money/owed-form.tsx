import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { ActionSheetIOS, Alert } from '@/lib/dialogs';
import {
  addPerson,
  equalRows,
  expenseLabel,
  formatDayMonth,
  formatMoney,
  knownPeople,
  owedShortMinor,
  owedStatusLabel,
  owedText,
  parseAmountToMinor,
  parseSplitRows,
  rowsFromShares,
  todayIn,
  type Account,
  type OwedClosure,
  type OwedItem,
  type SplitRow,
  type Transaction,
} from '@life/domain';
import { Button, Field, Input, Panel, Row, Segmented, Text } from '@/components/ui';
import { useAccounts, useCloseOwed, useLinkOwedPayback, useOwed, usePayBackOwed, usePaybackCandidates, useRemoveOwed, useSetOwed, useSettleableExpenses, useSplitOwed, useUnlinkOwedPayback } from '@/lib/money';
import { defaultPart, freeMinor, RecordedMoneyFields } from './recorded-money';
import { SplitFields } from './split-fields';
import { PeoplePicker } from './people-picker';

const title = (e: Pick<Transaction, 'merchant' | 'note'>) => e.merchant || e.note || 'Expense';

/**
 * Who owes you for an expense and how much of it, or the bill split between people; settle, forgive, open again or
 * remove. No item: pick the expense first. splitFirst: opened from "Split this bill".
 */
export function OwedForm({ item, splitFirst = false }: { item?: OwedItem; splitFirst?: boolean }) {
  const expenses = useSettleableExpenses(undefined, !item);
  const [picked, setPicked] = useState<Transaction | undefined>(undefined);
  const expense = item?.expense ?? picked;
  const [owedBy, setOwedBy] = useState(item?.owedBy ?? '');
  // Everyone you already have money with, to pick again when you add something new
  const overview = useOwed().data;
  const known = overview ? knownPeople([...overview.open, ...overview.closed, ...overview.unmarked].flatMap((i) => (i.shares?.length ? i.shares.map((x) => x.name) : [i.owedBy]))) : [];
  const [amount, setAmount] = useState(item?.owedMinor ? String(item.owedMinor / 100) : '');
  const [error, setError] = useState<string | null>(null);
  const set = useSetOwed();
  const splitMut = useSplitOwed();
  // One person (or several named together), or the bill split between people, you included
  const [mode, setMode] = useState<'one' | 'split'>(item?.shares?.length || splitFirst ? 'split' : 'one');
  const [rows, setRows] = useState<SplitRow[]>(() => (item?.shares?.length ? rowsFromShares(item.shares) : equalRows([], 2, item?.expense.amountMinor)));
  const close = useCloseOwed();
  const remove = useRemoveOwed();
  const payBack = usePayBackOwed();
  const linkMut = useLinkOwedPayback();
  const unlinkMut = useUnlinkOwedPayback();
  const accounts = (useAccounts().data ?? []).filter((a) => !a.archived);
  const pending = set.isPending || splitMut.isPending || close.isPending || remove.isPending || payBack.isPending || linkMut.isPending || unlinkMut.isPending;
  const marked = !!item?.status;
  // Recording money that came back: settle (Mark settled) also closes what's left, else only adds the money
  const [payback, setPayback] = useState<{ settle: boolean } | null>(null);
  const short = item ? owedShortMinor(item) : 0;

  function pickExpense() {
    const list = expenses.data ?? [];
    const options = [...list.map((e) => expenseLabel(e)), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Expense', options, cancelButtonIndex: list.length }, (i) => {
      const e = list[i];
      if (e) {
        setPicked(e);
        setRows((r) => equalRows(r, r.length + 1, e.amountMinor));
      }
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
    if (mode === 'split') {
      const parsed = parseSplitRows(rows, expense.amountMinor, expense.currency);
      if ('error' in parsed) return setError(parsed.error);
      return void run(() => splitMut.mutateAsync({ expenseId: expense.id, input: { people: parsed.people } }));
    }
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
        <Text variant="section">{item?.shares?.length ? 'Split bill' : marked ? 'Owed to me' : 'Someone owes me'}</Text>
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
        {item?.shares?.length ? (
          <Panel>
            <View style={{ gap: 6 }}>
              {item.shares.map((x) => (
                <Row key={x.id} between gap={8}>
                  <Text variant="label">{x.name}</Text>
                  <Text variant="label" tone={x.status === 'open' ? 'coral' : 'muted'}>
                    {formatMoney(x.shareMinor, item.expense.currency)}
                    {x.status === 'open' ? (x.paidBackMinor > 0 ? ` · ${formatMoney(x.remainingMinor, item.expense.currency)} left` : ' · owes you') : ` · ${owedStatusLabel[x.status].toLowerCase()}`}
                  </Text>
                </Row>
              ))}
              {item.myShareMinor != null ? (
                <Row between gap={8}>
                  <Text variant="label">You</Text>
                  <Text variant="label" tone="muted">
                    {formatMoney(item.myShareMinor, item.expense.currency)} · your share
                  </Text>
                </Row>
              ) : null}
            </View>
          </Panel>
        ) : null}
        <Segmented
          label="Who owes you"
          value={mode}
          onChange={(v) => {
            setMode(v);
            setError(null);
          }}
          options={[
            { value: 'one', label: 'Someone owes me' },
            { value: 'split', label: 'Split the bill' },
          ]}
        />
        {mode === 'split' ? (
          <SplitFields rows={rows} onRows={setRows} totalMinor={expense?.amountMinor} currency={expense?.currency} known={known} />
        ) : (
          <>
            <Field label="Who owes you">
              <Input value={owedBy} onChangeText={setOwedBy} placeholder="Islam, Ahmed, Omar" accessibilityLabel="Who owes you" autoFocus={!!item} />
            </Field>
            <PeoplePicker names={known} onPick={(n) => setOwedBy((v) => addPerson(v, n))} />
            <Field label={`How much they owe${expense ? ` (${expense.currency})` : ''}`}>
              <Input
                value={amount}
                onChangeText={setAmount}
                keyboardType="decimal-pad"
                placeholder={expense ? `${expense.amountMinor / 100} (the whole expense)` : undefined}
                accessibilityLabel="How much they owe"
              />
            </Field>
          </>
        )}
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
  onSave: (input: { amountMinor: number; accountId: string; shareId?: string }) => void;
  onLink: (input: { transactionId: string; amountMinor: number; shareId?: string }) => void;
  onSettleWithoutMoney?: () => void;
}) {
  const e = item.expense;
  // A split bill: who the money came from, and what that person still owes
  const shares = item.shares ?? [];
  const [shareId, setShareId] = useState((shares.find((x) => x.status === 'open') ?? shares[0])?.id ?? '');
  const person = shares.find((x) => x.id === shareId);
  const short = person ? person.remainingMinor : owedShortMinor(item);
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

  function pickPerson() {
    const options = [...shares.map((x) => `${x.name} · ${x.remainingMinor ? `${formatMoney(x.remainingMinor, e.currency)} left` : 'paid'}`), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'From', options, cancelButtonIndex: shares.length }, (i) => {
      const x = shares[i];
      if (!x) return;
      setShareId(x.id);
      setAmount(x.remainingMinor ? String(x.remainingMinor / 100) : '');
    });
  }

  function link() {
    if (!tx) return setError('Pick the money that came back');
    const amountMinor = parseAmountToMinor(part, tx.currency);
    if (!amountMinor) return setError('Enter how much of it paid this back');
    if (amountMinor > freeMinor(tx)) return setError(freeMinor(tx) < tx.amountMinor ? `Only ${formatMoney(freeMinor(tx), tx.currency)} of it is still free` : `That's more than the ${formatMoney(tx.amountMinor, tx.currency)} you picked`);
    setError(null);
    onLink({ transactionId: tx.id, amountMinor, ...(person ? { shareId: person.id } : {}) });
  }

  function save() {
    if (linking) return link();
    const amountMinor = parseAmountToMinor(amount, e.currency);
    if (!amountMinor) return setError('Enter how much came back');
    if (!account) return setError('Pick the account it went into');
    setError(null);
    onSave({ amountMinor, accountId: account.id, ...(person ? { shareId: person.id } : {}) });
  }

  return (
    <Panel>
      <View style={{ gap: 12 }}>
        <Text variant="bodyMedium">{settle ? 'Settle it: how much came back?' : 'Record money received'}</Text>
        {shares.length ? (
          <Field label="From">
            <Button onPress={pickPerson} accessibilityLabel="Who the money came from">
              {person ? person.name : 'Pick the person'}
            </Button>
          </Field>
        ) : null}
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
