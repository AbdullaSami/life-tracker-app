import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { ActionSheetIOS, Alert } from '@/lib/dialogs';
import { debtShortMinor, debtText, formatDayMonth, formatMoney, knownPeople, parseAmountToMinor, todayIn, type Account, type Debt, type OwedClosure, type Transaction } from '@life/domain';
import { Button, Field, Input, Panel, Row, Segmented, Text } from '@/components/ui';
import { DateTimePicker } from '@/components/ui/date-picker';
import { useAccounts, useCreateDebt, useDebtMove, useDebts, useLinkRepayment, useRemoveDebt, useRepaymentCandidates, useUnlinkRepayment, useUpdateDebt } from '@/lib/money';
import { defaultPart, RecordedMoneyFields } from './recorded-money';
import { PeoplePicker } from './people-picker';
import { useTheme } from '@/theme';

const day = (iso: string) => formatDayMonth(todayIn(undefined, new Date(iso)));
/** The day picked: now when it is today (keeps the real time), else that day. */
const when = (d: Date) => (todayIn(undefined, d) === todayIn(undefined) ? undefined : d.toISOString());

/** I borrowed money (no debt), or one loan: pay back, borrow more, settle, forgive, open again, rename or remove. */
export function DebtForm({ debt }: { debt?: Debt }) {
  const { colors } = useTheme();
  const accounts = (useAccounts().data ?? []).filter((a) => !a.archived);
  const create = useCreateDebt();
  const update = useUpdateDebt();
  const remove = useRemoveDebt();
  const moveMut = useDebtMove();
  const linkMut = useLinkRepayment();
  const unlinkMut = useUnlinkRepayment();
  const pending = create.isPending || update.isPending || remove.isPending || moveMut.isPending || linkMut.isPending || unlinkMut.isPending;
  const [lender, setLender] = useState(debt?.lender ?? '');
  const debts = useDebts().data;
  const lenders = debts ? knownPeople([...debts.open, ...debts.closed].map((d) => d.lender)) : [];
  const [note, setNote] = useState(debt?.note ?? '');
  const [amount, setAmount] = useState('');
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const account = accounts.find((a) => a.id === picked) ?? accounts.find((a) => a.kind === 'cash') ?? accounts[0];
  const [date, setDate] = useState(() => new Date());
  const [error, setError] = useState<string | null>(null);
  const [moving, setMoving] = useState<'repay' | 'borrow' | null>(null);
  const label = (id: string) => accounts.find((a) => a.id === id)?.name ?? 'account';

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    }
  }

  function pickAccount() {
    const options = [...accounts.map((a) => a.name), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Into account', options, cancelButtonIndex: accounts.length }, (i) => {
      const a = accounts[i];
      if (a) setPicked(a.id);
    });
  }

  function save() {
    if (!lender.trim()) return setError('Say who lent you the money');
    if (debt) return void run(() => update.mutateAsync({ id: debt.id, input: { lender: lender.trim(), note: note.trim() || null } }));
    const amountMinor = parseAmountToMinor(amount, account?.currency);
    if (!amountMinor) return setError('Enter how much you borrowed');
    if (!account) return setError('Pick the account it went into');
    void run(() => create.mutateAsync({ lender: lender.trim(), amountMinor, accountId: account.id, note: note.trim() || undefined, occurredAt: when(date) }));
  }

  const closeAs = (closed: OwedClosure | null) => debt && void run(() => update.mutateAsync({ id: debt.id, input: { closed } }));

  function confirmRemove() {
    if (!debt) return;
    Alert.alert('Remove this loan?', 'The money it recorded (borrowed and paid back) is deleted too. You can restore each one from its history.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => void run(() => remove.mutateAsync(debt.id)) },
    ]);
  }

  const moves = debt
    ? [...debt.borrows.map((m) => ({ ...m, kind: 'Borrowed' })), ...debt.repayments.map((m) => ({ ...m, kind: 'Paid back' }))].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
    : [];
  const f = (m: number) => formatMoney(m, debt?.currency ?? 'EGP');

  function confirmUnlink(transactionId: string) {
    if (!debt) return;
    Alert.alert('Unlink this money from the loan?', 'It stays recorded, as an ordinary expense that counts as spending. To remove it completely, delete it from Money.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Unlink', style: 'destructive', onPress: () => void run(() => unlinkMut.mutateAsync({ id: debt.id, transactionId })) },
    ]);
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
        <Text variant="section">{debt ? `Borrowed from ${debt.lender}` : 'I borrowed money'}</Text>
        {debt ? (
          <Panel>
            <View style={{ gap: 4 }}>
              <Text variant="bodyMedium">{debtText(debt)}</Text>
              {moves.map((m) => (
                <Row key={m.id} between gap={8}>
                  <View style={{ flex: 1 }}>
                    <Text variant="label" tone="muted">
                      {day(m.occurredAt)} · {m.kind} {f(m.amountMinor)}
                      {m.totalMinor > m.amountMinor ? ` of ${f(m.totalMinor)}` : ''} · {m.kind === 'Borrowed' ? 'into' : 'from'} {label(m.accountId)}
                      {m.merchant && m.merchant !== debt.lender ? ` · ${m.merchant}` : ''}
                    </Text>
                  </View>
                  {m.kind === 'Paid back' ? (
                    <Button variant="ghost" onPress={() => confirmUnlink(m.id)} disabled={pending} accessibilityLabel="Unlink from the loan">
                      Unlink
                    </Button>
                  ) : null}
                </Row>
              ))}
            </View>
          </Panel>
        ) : null}
        <Field label="Who lent it">
          <Input value={lender} onChangeText={setLender} placeholder="Omar" accessibilityLabel="Who lent it" autoFocus={!debt} />
        </Field>
        {!debt ? <PeoplePicker names={lenders} onPick={setLender} /> : null}
        {!debt ? (
          <>
            <Field label={`How much${account ? ` (${account.currency})` : ''}`}>
              <Input value={amount} onChangeText={setAmount} keyboardType="decimal-pad" accessibilityLabel="How much you borrowed" />
            </Field>
            <Field label="Into account">
              <Button onPress={pickAccount} disabled={!accounts.length} accessibilityLabel="Into account">
                {account ? account.name : 'Loading accounts…'}
              </Button>
            </Field>
            <Row between>
              <Text>Day</Text>
              <DateTimePicker value={date} mode="date" display="compact" maximumDate={new Date()} onChange={(_, d) => d && setDate(d)} accentColor={colors.nile} accessibilityLabel="Day you borrowed it" />
            </Row>
          </>
        ) : null}
        <Field label="Note">
          <Input value={note} onChangeText={setNote} placeholder="What it was for (optional)" accessibilityLabel="Note" />
        </Field>
        {error ? (
          <Text variant="label" tone="coral" accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        <Button variant={debt ? undefined : 'primary'} block onPress={save} disabled={pending}>
          {pending ? 'Saving…' : debt ? 'Save name and note' : `Add to ${account?.name ?? 'account'}`}
        </Button>
        {!debt ? (
          <Text variant="label" tone="muted">
            The balance of that account goes up. This is not income, and paying it back is not spending.
          </Text>
        ) : null}
        {debt && moving ? (
          <MoveForm
            debt={debt}
            kind={moving}
            accounts={accounts.filter((a) => a.currency === debt.currency)}
            pending={pending}
            onCancel={() => setMoving(null)}
            onSave={(input) => void run(() => moveMut.mutateAsync({ id: debt.id, kind: moving, input }))}
            onLink={(input) => void run(() => linkMut.mutateAsync({ id: debt.id, input }))}
          />
        ) : null}
        {debt && !moving && debt.status === 'open' ? (
          <>
            <Row gap={8}>
              <View style={{ flex: 1 }}>
                <Button block variant="primary" onPress={() => setMoving('repay')} disabled={pending}>
                  Pay back
                </Button>
              </View>
              <View style={{ flex: 1 }}>
                <Button block onPress={() => setMoving('borrow')} disabled={pending}>
                  Borrowed more
                </Button>
              </View>
            </Row>
            <Row gap={8}>
              <View style={{ flex: 1 }}>
                <Button block variant="ghost" onPress={() => closeAs('settled')} disabled={pending}>
                  Mark settled
                </Button>
              </View>
              <View style={{ flex: 1 }}>
                <Button block variant="ghost" onPress={() => closeAs('forgiven')} disabled={pending}>
                  Forgiven
                </Button>
              </View>
            </Row>
          </>
        ) : null}
        {debt && !moving && debt.status === 'settled' && debtShortMinor(debt) > 0 ? (
          <Button block onPress={() => setMoving('repay')} disabled={pending}>
            Record money paid back
          </Button>
        ) : null}
        {debt && !moving && (debt.status === 'settled' || debt.status === 'forgiven') ? (
          <Button block variant="ghost" onPress={() => closeAs(null)} disabled={pending}>
            Open again
          </Button>
        ) : null}
        {debt ? (
          <Button variant="danger" block onPress={confirmRemove} disabled={pending}>
            Remove
          </Button>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Paying back (or borrowing more): how much, which account, which day. Defaults: what is still owed, from your cash. */
function MoveForm({
  debt,
  kind,
  accounts,
  pending,
  onCancel,
  onSave,
  onLink,
}: {
  debt: Debt;
  kind: 'repay' | 'borrow';
  accounts: Account[];
  pending: boolean;
  onCancel: () => void;
  onSave: (input: { amountMinor: number; accountId: string; occurredAt?: string }) => void;
  onLink: (input: { transactionId: string; amountMinor: number }) => void;
}) {
  const { colors } = useTheme();
  const short = debtShortMinor(debt);
  const [amount, setAmount] = useState(kind === 'repay' && short ? String(short / 100) : '');
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const account = accounts.find((a) => a.id === picked) ?? accounts.find((a) => a.kind === 'cash') ?? accounts[0];
  const [date, setDate] = useState(() => new Date());
  const [error, setError] = useState<string | null>(null);
  // Paying back: new money (cash, by hand), or money already recorded (an InstaPay from a bank message)
  const [source, setSource] = useState<'new' | 'recorded'>('new');
  const recorded = useRepaymentCandidates(debt.id, kind === 'repay' && source === 'recorded');
  const [tx, setTx] = useState<Transaction | null>(null);
  const [part, setPart] = useState('');
  const linking = kind === 'repay' && source === 'recorded';

  function link() {
    if (!tx) return setError('Pick the money that paid it back');
    const amountMinor = parseAmountToMinor(part, debt.currency);
    if (!amountMinor) return setError('Enter how much of it paid the loan back');
    if (amountMinor > tx.amountMinor) return setError(`That's more than the ${formatMoney(tx.amountMinor, tx.currency)} you picked`);
    setError(null);
    onLink({ transactionId: tx.id, amountMinor });
  }

  function pickAccount() {
    const options = [...accounts.map((a) => a.name), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: kind === 'repay' ? 'From account' : 'Into account', options, cancelButtonIndex: accounts.length }, (i) => {
      const a = accounts[i];
      if (a) setPicked(a.id);
    });
  }

  function save() {
    if (linking) return link();
    const amountMinor = parseAmountToMinor(amount, debt.currency);
    if (!amountMinor) return setError(kind === 'repay' ? 'Enter how much you paid back' : 'Enter how much you borrowed');
    if (!account) return setError(`Pick an account in ${debt.currency}`);
    setError(null);
    onSave({ amountMinor, accountId: account.id, occurredAt: when(date) });
  }

  return (
    <Panel>
      <View style={{ gap: 12 }}>
        <Text variant="bodyMedium">{kind === 'repay' ? `Pay back ${debt.lender}` : `Borrowed more from ${debt.lender}`}</Text>
        {kind === 'repay' ? (
          <Segmented
            label="How you paid it back"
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
        ) : null}
        {linking ? (
          <RecordedMoneyFields
            list={recorded.data}
            loading={recorded.isLoading}
            error={recorded.error ? recorded.error.message : null}
            accounts={accounts}
            picked={tx}
            onPick={(x) => {
              setTx(x);
              setPart(defaultPart(x, short, true));
            }}
            amount={part}
            onAmount={setPart}
            leftMinor={short}
            currency={debt.currency}
            kind="out"
          />
        ) : (
          <>
            <Field label={`Amount (${debt.currency})`}>
              <Input value={amount} onChangeText={setAmount} keyboardType="decimal-pad" accessibilityLabel="Amount" autoFocus />
            </Field>
            {kind === 'repay' && short ? (
              <Text variant="label" tone="muted">
                {formatMoney(short, debt.currency)} is still to pay back. Paying it back is not spending.
              </Text>
            ) : null}
            <Field label={kind === 'repay' ? 'From account' : 'Into account'}>
              <Button onPress={pickAccount} disabled={!accounts.length} accessibilityLabel={kind === 'repay' ? 'From account' : 'Into account'}>
                {account ? account.name : `No account in ${debt.currency}`}
              </Button>
            </Field>
            <Row between>
              <Text>Day</Text>
              <DateTimePicker value={date} mode="date" display="compact" maximumDate={new Date()} onChange={(_, d) => d && setDate(d)} accentColor={colors.nile} accessibilityLabel="Day" />
            </Row>
          </>
        )}
        {error ? (
          <Text variant="label" tone="coral" accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        <Button variant="primary" block onPress={save} disabled={pending || (linking ? !tx : !account)}>
          {pending ? 'Saving…' : linking ? 'Link to the loan' : kind === 'repay' ? `Pay from ${account?.name ?? 'account'}` : `Add to ${account?.name ?? 'account'}`}
        </Button>
        <Button block variant="ghost" onPress={onCancel} disabled={pending}>
          Cancel
        </Button>
      </View>
    </Panel>
  );
}
