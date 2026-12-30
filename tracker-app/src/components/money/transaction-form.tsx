import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, TextInput, View } from 'react-native';
import { ActionSheetIOS, Alert } from '@/lib/dialogs';
import { DateTimePicker } from '@/components/ui/date-picker';
import { router } from 'expo-router';
import { canGetCashForInstapay, canHaveAtmFee, DUPLICATE_WINDOW_HOURS, instapayCashNote, expenseLabel, formatMoney, parseAmountToMinor, savingsDirection, snapshotLine, type Direction, type SmsMessage, type Transaction } from '@life/domain';
import { Button, Chips, Field, Icon, Panel, Row, Segmented, Switch, Text } from '@/components/ui';
import {
  accountLabel,
  historyLookups,
  useAccounts,
  useBanks,
  useCategories,
  useCheckDuplicates,
  useCreateTransaction,
  useDeleteTransaction,
  useSettleableExpenses,
  useUpdateTransaction,
} from '@/lib/money';
import { TransactionHistory } from './transaction-history';
import { useResolveReview } from '@/lib/review';
import { useOpenCollections, useProjects } from '@/lib/tasks';
import { makeStyles, textStyles, useTheme } from '@/theme';

/** Deposit and withdraw are transfers between a bank account and your cash account. */
type Mode = Direction | 'deposit' | 'withdraw';
const directions: { value: Mode; label: string }[] = [
  { value: 'out', label: 'Expense' },
  { value: 'in', label: 'Income' },
  { value: 'transfer', label: 'Transfer' },
];
const cashMoves: { value: Mode; label: string }[] = [
  { value: 'deposit', label: 'Deposit' },
  { value: 'withdraw', label: 'Withdraw' },
];

/** Add or edit a transaction, or confirm a bank message from the review inbox. Three taps for a cash expense: amount, category, Save. */
export function TransactionForm({ tx, review, presetMove, presetBankId }: { tx?: Transaction; review?: SmsMessage; presetMove?: 'deposit' | 'withdraw'; presetBankId?: string }) {
  const s0 = review?.suggestion ?? undefined;
  const resolve = useResolveReview();
  const accounts = useAccounts();
  const banks = useBanks().data;
  const categories = useCategories();
  const create = useCreateTransaction();
  const update = useUpdateTransaction();
  const remove = useDeleteTransaction();
  const checkDuplicates = useCheckDuplicates();
  const [checking, setChecking] = useState(false);
  const { colors } = useTheme();
  const s = useStyles();

  const active = (accounts.data ?? []).filter((a) => !a.archived || a.id === tx?.accountId);
  const [mode, setMode] = useState<Mode>(presetMove ?? tx?.direction ?? s0?.direction ?? 'out');
  const cashMove = mode === 'deposit' || mode === 'withdraw' ? mode : null;
  const direction: Direction = cashMove ? 'transfer' : (mode as Direction);
  const [bankId, setBankId] = useState<string | undefined>(presetBankId);
  const [amount, setAmount] = useState(tx ? String(tx.amountMinor / 100) : s0?.amountMinor ? String(s0.amountMinor / 100) : '');
  const [accountId, setAccountId] = useState<string | undefined>(tx?.accountId ?? s0?.accountId);
  const [toAccountId, setToAccountId] = useState<string | undefined>(tx?.transferAccountId ?? undefined);
  const [categoryId, setCategoryId] = useState<string | null>(tx?.categoryId ?? s0?.categoryId ?? null);
  const [when, setWhen] = useState(() => (tx ? new Date(tx.occurredAt) : review ? new Date(review.receivedAt) : new Date()));
  const [latest] = useState(() => new Date(Date.now() + 24 * 60 * 60 * 1000));
  const [merchant, setMerchant] = useState(tx?.merchant ?? s0?.merchant ?? '');
  const [note, setNote] = useState(tx?.note ?? '');
  const [projectId, setProjectId] = useState<string | null>(tx?.projectId ?? null);
  const [collectionId, setCollectionId] = useState<string | null>(null);
  const [countsAsSavings, setCountsAsSavings] = useState(tx?.countsAsSavings ?? true);
  const [settlesId, setSettlesId] = useState<string | null>(tx?.settlesTransactionId ?? null);
  const projects = (useProjects().data ?? []).filter((p) => p.status === 'active' || p.status === 'on_hold' || p.id === tx?.projectId);
  const allPayments = useOpenCollections().data ?? [];
  // With a project picked, only its payments are offered
  const payments = projectId ? allPayments.filter((c) => c.projectId === projectId) : allPayments;
  const project = projects.find((p) => p.id === projectId);
  const payment = allPayments.find((c) => c.id === collectionId);

  // Default account: the cash account, else the first one
  const bankAccounts = active.filter((a) => a.kind !== 'cash');
  const bank = bankAccounts.find((a) => a.id === bankId) ?? bankAccounts[0];
  const account = cashMove ? bank : (active.find((a) => a.id === accountId) ?? active.find((a) => a.kind === 'cash') ?? active[0]);
  const toAccount = active.find((a) => a.id === toAccountId);
  const kind = direction === 'in' ? 'income' : 'expense';
  const cats = (categories.data ?? []).filter((c) => c.kind === kind);
  // Income in a category like "Settling an account or an invoice": pick the expense it pays you back for.
  const settles = direction === 'in' && !!categories.data?.find((c) => c.id === categoryId)?.settlesExpenses;
  const expenses = useSettleableExpenses(tx?.settlesTransactionId ?? undefined, settles).data ?? [];
  const settled = expenses.find((e) => e.id === settlesId) ?? (tx?.settles?.id === settlesId ? tx?.settles : undefined);

  function pickAccount(title: string, exclude: string | undefined, set: (id: string) => void, only = active) {
    const options = only.filter((a) => a.id !== exclude);
    ActionSheetIOS.showActionSheetWithOptions({ title, options: [...options.map((a) => accountLabel(a, banks)), 'Cancel'], cancelButtonIndex: options.length }, (i) => {
      const a = options[i];
      if (a) set(a.id);
    });
  }

  // A bank message about an ATM withdrawal: the money moved to your cash account, it was not spent.
  const cashAccount = active.find((a) => a.kind === 'cash');
  // You sent someone money by InstaPay and they gave you the same amount in cash
  const instapay = !!(tx?.instapay || review?.instapay);
  const cashAccounts = active.filter((a) => a.kind === 'cash' && !a.archived && (!account || a.currency === account.currency));
  const canGetCash = !cashMove && canGetCashForInstapay(instapay, direction, account, cashAccounts.length > 0);
  const canMarkWithdrawal = !canGetCash && direction === 'out' && !!cashAccount && !!account && account.kind !== 'cash' && (!!review || tx?.source === 'sms');

  // Money moving into or out of a savings account: you choose whether it counts toward what you saved.
  const [fromAcc, toAcc] = cashMove ? (cashMove === 'deposit' ? [cashAccount, bank] : [bank, cashAccount]) : [account, toAccount];
  const savingsMove = savingsDirection(direction, fromAcc, toAcc);
  // Cash out of a bank account at another bank's ATM: the bank keeps a 5 EGP fee, saved with the withdrawal
  const [atmFee, setAtmFee] = useState(tx ? !!tx.atmFee : !!s0?.atmFee);
  // No ATM fee for cash you got for an InstaPay transfer: no ATM was used
  const withdrawalFee = !instapay && canHaveAtmFee(direction, fromAcc?.currency ?? '', fromAcc, toAcc);

  function pickProject() {
    const options = ['No project', ...projects.map((p) => p.name), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Project', options, cancelButtonIndex: options.length - 1 }, (i) => {
      const next = i === 0 ? null : i <= projects.length ? projects[i - 1]!.id : undefined;
      if (next === undefined) return;
      setProjectId(next);
      // A payment belongs to one project: drop it when you switch to another
      if (collectionId && allPayments.find((c) => c.id === collectionId)?.projectId !== next) setCollectionId(null);
    });
  }

  /** An incoming bank message can be marked as one of the payments you were waiting for. */
  function pickPayment() {
    const label = (c: (typeof payments)[number]) => `${projects.find((p) => p.id === c.projectId)?.name ?? 'Project'}: ${c.title} · ${formatMoney(c.amountMinor, c.currency)}`;
    const options = ['Not a project payment', ...payments.map(label), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Project payment', options, cancelButtonIndex: options.length - 1 }, (i) => {
      if (i === 0) setCollectionId(null);
      else if (i <= payments.length) {
        const c = payments[i - 1]!;
        setCollectionId(c.id);
        setProjectId(c.projectId);
      }
    });
  }

  function pickExpense() {
    const options = ['No expense', ...expenses.map((e) => expenseLabel(e)), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Expense it settles', message: 'The expense this money pays you back for', options, cancelButtonIndex: options.length - 1 }, (i) => {
      if (i === 0) setSettlesId(null);
      else if (i <= expenses.length) setSettlesId(expenses[i - 1]!.id);
    });
  }

  /**
   * `asWithdrawal`: the money went to your cash account. `gotCash`: the cash account someone who got your
   * InstaPay transfer gave you the cash into. `notDuplicateOf`: you were warned these look like the same money and chose Save anyway.
   */
  async function save(asWithdrawal = false, notDuplicateOf?: string[], gotCash?: (typeof active)[number]) {
    if (checking) return;
    const amountMinor = parseAmountToMinor(amount);
    if (!amountMinor) return Alert.alert('Enter an amount', 'For example 65 or 1,250.50');
    if (!account) return Alert.alert('Add an account first', 'Add one on the dashboard under Banks and accounts.');
    const dir: Direction = asWithdrawal || cashMove ? 'transfer' : direction;
    let from = account;
    let to = gotCash ?? (asWithdrawal ? cashAccount : toAccount);
    if (cashMove) {
      // Deposit: cash goes into the bank account. Withdraw: cash comes out of it.
      if (!cashAccount) return Alert.alert('Add a cash account first');
      [from, to] = cashMove === 'deposit' ? [cashAccount, bank!] : [bank!, cashAccount];
    }
    if (dir === 'transfer' && !to) return Alert.alert('Pick the account the money goes to');
    const input = {
      direction: dir,
      amountMinor,
      accountId: from.id,
      transferAccountId: dir === 'transfer' ? to!.id : null,
      categoryId: dir === 'transfer' ? null : categoryId,
      occurredAt: when.toISOString(),
      merchant: dir === 'transfer' ? null : merchant.trim() || null,
      note: note.trim() || (gotCash ? instapayCashNote(merchant) : asWithdrawal || cashMove === 'withdraw' ? 'Cash withdrawal' : cashMove === 'deposit' ? 'Cash deposit' : null) || null,
      projectId: dir === 'transfer' ? null : projectId,
      collectionId: dir === 'in' ? collectionId : null,
      countsAsSavings,
      settlesTransactionId: dir === 'in' && settles ? settlesId : null,
      atmFee: gotCash ? false : withdrawalFee && !asWithdrawal ? atmFee : undefined,
    };
    // Look for the same money already recorded: when adding, confirming a bank message, or when an edit
    // changes the amount, accounts, type or date. Offline, the check says nothing and the save goes ahead.
    const moved =
      !tx ||
      tx.amountMinor !== amountMinor ||
      tx.accountId !== input.accountId ||
      tx.direction !== dir ||
      (dir === 'transfer' && tx.transferAccountId !== input.transferAccountId) ||
      new Date(tx.occurredAt).getTime() !== when.getTime();
    if (!notDuplicateOf && moved) {
      setChecking(true);
      const hits = await checkDuplicates({
        accountId: input.accountId,
        direction: dir,
        amountMinor,
        currency: from.currency as Transaction['currency'],
        transferAccountId: input.transferAccountId,
        occurredAt: input.occurredAt,
        excludeId: tx?.id,
      });
      setChecking(false);
      if (hits.length) {
        const lookups = historyLookups(accounts.data, banks, categories.data);
        Alert.alert(
          'This looks like money you already recorded',
          `Same amount, same account and way, within ${DUPLICATE_WINDOW_HOURS} hours:\n\n${hits.map((h) => `• ${snapshotLine(h, lookups)}${h.source === 'sms' ? ' (bank message)' : ''}`).join('\n')}\n\nA bank message and an entry by hand for the same withdrawal count twice.`,
          [
            { text: "Don't save", style: 'cancel' },
            { text: 'Save anyway', style: 'destructive', onPress: () => void save(asWithdrawal, hits.map((h) => h.id), gotCash) },
          ],
        );
        return;
      }
    }
    const final = notDuplicateOf ? { ...input, notDuplicateOf } : input;
    const onError = (e: Error) => Alert.alert('Could not save', e.message);
    if (review) resolve.mutate({ id: review.id, action: { action: 'confirm', transaction: final } }, { onError });
    else if (tx) update.mutate({ id: tx.id, patch: final }, { onError });
    else create.mutate(final, { onError });
    // Close right away: offline, the save is queued and sent when you are back online.
    router.back();
  }

  /** "Got cash for it": straight to your cash account, or the one you pick when you have several. */
  function gotCashForIt() {
    if (cashAccounts.length === 1) return void save(true, undefined, cashAccounts[0]);
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Cash went to', options: [...cashAccounts.map((a) => accountLabel(a, banks)), 'Cancel'], cancelButtonIndex: cashAccounts.length },
      (i) => {
        const a = cashAccounts[i];
        if (a) void save(true, undefined, a);
      },
    );
  }

  function confirmDelete() {
    if (!tx) return;
    Alert.alert('Delete this transaction?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          remove.mutate(tx.id, { onError: (e) => Alert.alert('Could not delete', e.message) });
          router.back();
        },
      },
    ]);
  }

  const saveLabel = review ? 'Confirm and save' : tx ? 'Save changes' : direction === 'in' ? 'Save income' : cashMove === 'deposit' ? 'Save deposit' : cashMove === 'withdraw' ? 'Save withdrawal' : direction === 'transfer' ? 'Save transfer' : 'Save expense';

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
        <Row between>
          <Button variant="ghost" onPress={() => router.back()}>
            Cancel
          </Button>
          <Text variant="section" accessibilityRole="header">
            {review ? 'Confirm bank message' : tx ? 'Edit transaction' : 'Add transaction'}
          </Text>
          <Button variant="ghost" onPress={() => void save()} disabled={checking}>
            {checking ? 'Checking…' : 'Save'}
          </Button>
        </Row>

        {review ? (
          <Text variant="label" tone="muted">
            {`“${review.body}”`}
          </Text>
        ) : null}

        {tx?.isAdjustment ? (
          <Text variant="label" tone="muted">
            Balance adjustment from a cash check. It changes the balance only, and is never counted as income, spending or saved.
          </Text>
        ) : null}

        <Segmented label="Type" value={mode} onChange={setMode} options={tx ? directions : [...directions, ...cashMoves]} />

        <View style={s.amount}>
          <TextInput
            value={amount}
            onChangeText={setAmount}
            placeholder="0"
            placeholderTextColor={colors.inkMuted}
            keyboardType="decimal-pad"
            autoFocus={!tx}
            accessibilityLabel={`Amount in ${account?.currency ?? 'EGP'}`}
            style={[textStyles.display, s.amountInput]}
            maxFontSizeMultiplier={1.3}
          />
          <Text variant="section" tone="muted">
            {account?.currency ?? 'EGP'}
          </Text>
        </View>

        {direction !== 'transfer' ? (
          <Field label="Category">
            <Chips
              label="Category"
              value={categoryId ? [categoryId] : []}
              onChange={(v) => setCategoryId(v.filter((x) => x !== categoryId)[0] ?? null)}
              options={cats.map((c) => ({ value: c.id, label: c.name }))}
            />
          </Field>
        ) : null}

        <Panel list>
          {cashMove ? (
            <SheetRow label="Bank account" value={accountLabel(bank, banks)} onPress={() => pickAccount('Bank account', undefined, setBankId, bankAccounts)} />
          ) : (
            <SheetRow label={direction === 'transfer' ? 'From' : 'Account'} value={accountLabel(account, banks)} onPress={() => pickAccount('Account', undefined, setAccountId)} />
          )}
          {direction === 'transfer' && !cashMove ? (
            <SheetRow label="To" value={toAccount ? accountLabel(toAccount, banks) : 'Choose'} onPress={() => pickAccount('To account', account?.id, setToAccountId)} />
          ) : null}
          <View style={s.row}>
            <Text style={{ flex: 1 }}>Date</Text>
            <DateTimePicker
              value={when}
              mode="datetime"
              display="compact"
              maximumDate={latest}
              onChange={(_, d) => d && setWhen(d)}
              accentColor={colors.nile}
              accessibilityLabel="Date and time"
            />
          </View>
          {direction !== 'transfer' ? (
            <View style={s.row}>
              <Text style={{ width: 90 }}>{direction === 'in' ? 'From' : 'Merchant'}</Text>
              <TextInput
                value={merchant}
                onChangeText={setMerchant}
                placeholder={direction === 'in' ? 'Splendid Ads' : 'Koshary El Tahrir'}
                placeholderTextColor={colors.inkMuted}
                style={[textStyles.body, s.inlineInput]}
                accessibilityLabel={direction === 'in' ? 'From' : 'Merchant'}
              />
            </View>
          ) : null}
          {direction !== 'transfer' && projects.length ? (
            <SheetRow label="Project" value={project?.name ?? 'None'} onPress={pickProject} />
          ) : null}
          {direction === 'in' && payments.length ? (
            <SheetRow label="Project payment" value={payment ? payment.title : 'None'} onPress={pickPayment} />
          ) : null}
          {settles ? <SheetRow label="Expense it settles" value={settled ? (settled.merchant ?? settled.note ?? 'Expense') : 'None'} onPress={pickExpense} /> : null}
          {withdrawalFee ? (
            <View style={s.row}>
              <View style={{ flex: 1 }}>
                <Text>{"Another bank's ATM"}</Text>
                <Text variant="label" tone="muted">
                  Adds the 5 EGP bank fee from the same account
                </Text>
              </View>
              <Switch value={atmFee} onValueChange={setAtmFee} label="Another bank's ATM" />
            </View>
          ) : null}
          {savingsMove ? (
            <View style={s.row}>
              <View style={{ flex: 1 }}>
                <Text>{savingsMove === 'in' ? 'Counts as savings' : 'Comes out of savings'}</Text>
                <Text variant="label" tone="muted">
                  {savingsMove === 'in' ? 'Off when the money only passes through savings' : "Off when it wasn't counted as saved"}
                </Text>
              </View>
              <Switch value={countsAsSavings} onValueChange={setCountsAsSavings} label={savingsMove === 'in' ? 'Counts as savings' : 'Comes out of savings'} />
            </View>
          ) : null}
          <View style={s.row}>
            <Text style={{ width: 90 }}>Note</Text>
            <TextInput value={note} onChangeText={setNote} placeholder="Lunch" placeholderTextColor={colors.inkMuted} style={[textStyles.body, s.inlineInput]} accessibilityLabel="Note" />
          </View>
        </Panel>

        <Button variant="primary" block onPress={() => void save()} disabled={checking}>
          {checking ? 'Checking…' : saveLabel}
        </Button>
        {canMarkWithdrawal ? (
          <Button block onPress={() => void save(true)} disabled={checking}>
            Mark as cash withdrawal
          </Button>
        ) : null}
        {canGetCash ? (
          <>
            <Button block onPress={gotCashForIt} disabled={checking}>
              Got cash for it
            </Button>
            <Text variant="label" tone="muted">
              They gave you the same amount in cash: it moves to your cash account, the InstaPay fee stays on the bank account.
            </Text>
          </>
        ) : null}
        {tx ? (
          <Button variant="danger" block onPress={confirmDelete}>
            Delete transaction
          </Button>
        ) : null}
        {tx?.debtId ? (
          <Button block variant="ghost" icon="wallet" onPress={() => router.push(`/debt/${tx.debtId}`)}>
            {tx.direction === 'in' ? 'Borrowed: open the loan' : 'Paid back: open the loan'}
          </Button>
        ) : null}
        {tx?.direction === 'out' && !tx.debtId ? (
          <Button block variant="ghost" icon="wallet" onPress={() => router.push(`/owed/${tx.id}`)}>
            Someone owes me for this
          </Button>
        ) : null}
        {tx?.direction === 'out' && !tx.debtId && !tx.isAdjustment ? (
          <Button block variant="ghost" icon="wallet" onPress={() => router.push(`/owed/${tx.id}?split=1`)}>
            Split this bill between people
          </Button>
        ) : null}
        {tx ? <TransactionHistory transactionId={tx.id} /> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function SheetRow({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  const s = useStyles();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
      <Text style={{ flex: 1 }}>{label}</Text>
      <Text tone="muted">{value}</Text>
      <Icon name="chevron-right" size={18} color="inkMuted" />
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  sheet: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 40, gap: 20 },
  amount: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 8, paddingVertical: 12 },
  amountInput: { color: c.ink, minWidth: 60, textAlign: 'center', padding: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 48 },
  inlineInput: { flex: 1, color: c.ink, textAlign: 'right', padding: 0 },
}));
