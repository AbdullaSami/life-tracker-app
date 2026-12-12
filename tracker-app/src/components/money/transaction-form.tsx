import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, TextInput, View } from 'react-native';
import { ActionSheetIOS, Alert } from '@/lib/dialogs';
import { DateTimePicker } from '@/components/ui/date-picker';
import { router } from 'expo-router';
import { parseAmountToMinor, type Direction, type SmsMessage, type Transaction } from '@life/domain';
import { Button, Chips, Field, Icon, Panel, Row, Segmented, Text } from '@/components/ui';
import { accountLabel, useAccounts, useBanks, useCategories, useCreateTransaction, useDeleteTransaction, useUpdateTransaction } from '@/lib/money';
import { useResolveReview } from '@/lib/review';
import { makeStyles, textStyles, useTheme } from '@/theme';

const directions: { value: Direction; label: string }[] = [
  { value: 'out', label: 'Expense' },
  { value: 'in', label: 'Income' },
  { value: 'transfer', label: 'Transfer' },
];

/** Add or edit a transaction, or confirm a bank message from the review inbox. Three taps for a cash expense: amount, category, Save. */
export function TransactionForm({ tx, review }: { tx?: Transaction; review?: SmsMessage }) {
  const s0 = review?.suggestion ?? undefined;
  const resolve = useResolveReview();
  const accounts = useAccounts();
  const banks = useBanks().data;
  const categories = useCategories();
  const create = useCreateTransaction();
  const update = useUpdateTransaction();
  const remove = useDeleteTransaction();
  const { colors } = useTheme();
  const s = useStyles();

  const active = (accounts.data ?? []).filter((a) => !a.archived || a.id === tx?.accountId);
  const [direction, setDirection] = useState<Direction>(tx?.direction ?? s0?.direction ?? 'out');
  const [amount, setAmount] = useState(tx ? String(tx.amountMinor / 100) : s0?.amountMinor ? String(s0.amountMinor / 100) : '');
  const [accountId, setAccountId] = useState<string | undefined>(tx?.accountId ?? s0?.accountId);
  const [toAccountId, setToAccountId] = useState<string | undefined>(tx?.transferAccountId ?? undefined);
  const [categoryId, setCategoryId] = useState<string | null>(tx?.categoryId ?? s0?.categoryId ?? null);
  const [when, setWhen] = useState(() => (tx ? new Date(tx.occurredAt) : review ? new Date(review.receivedAt) : new Date()));
  const [latest] = useState(() => new Date(Date.now() + 24 * 60 * 60 * 1000));
  const [merchant, setMerchant] = useState(tx?.merchant ?? s0?.merchant ?? '');
  const [note, setNote] = useState(tx?.note ?? '');

  // Default account: the cash account, else the first one
  const account = active.find((a) => a.id === accountId) ?? active.find((a) => a.kind === 'cash') ?? active[0];
  const toAccount = active.find((a) => a.id === toAccountId);
  const kind = direction === 'in' ? 'income' : 'expense';
  const cats = (categories.data ?? []).filter((c) => c.kind === kind);

  function pickAccount(title: string, exclude: string | undefined, set: (id: string) => void) {
    const options = active.filter((a) => a.id !== exclude);
    ActionSheetIOS.showActionSheetWithOptions({ title, options: [...options.map((a) => accountLabel(a, banks)), 'Cancel'], cancelButtonIndex: options.length }, (i) => {
      const a = options[i];
      if (a) set(a.id);
    });
  }

  // A bank message about an ATM withdrawal: the money moved to your cash account, it was not spent.
  const cashAccount = active.find((a) => a.kind === 'cash');
  const canMarkWithdrawal = direction === 'out' && !!cashAccount && !!account && account.kind !== 'cash' && (!!review || tx?.source === 'sms');

  function save(asWithdrawal = false) {
    const amountMinor = parseAmountToMinor(amount);
    if (!amountMinor) return Alert.alert('Enter an amount', 'For example 65 or 1,250.50');
    if (!account) return Alert.alert('Add an account first', 'Add one on the dashboard under Banks and accounts.');
    const dir: Direction = asWithdrawal ? 'transfer' : direction;
    const to = asWithdrawal ? cashAccount : toAccount;
    if (dir === 'transfer' && !to) return Alert.alert('Pick the account the money goes to');
    const input = {
      direction: dir,
      amountMinor,
      accountId: account.id,
      transferAccountId: dir === 'transfer' ? to!.id : null,
      categoryId: dir === 'transfer' ? null : categoryId,
      occurredAt: when.toISOString(),
      merchant: dir === 'transfer' ? null : merchant.trim() || null,
      note: note.trim() || (asWithdrawal ? 'Cash withdrawal' : null) || null,
    };
    const onError = (e: Error) => Alert.alert('Could not save', e.message);
    if (review) resolve.mutate({ id: review.id, action: { action: 'confirm', transaction: input } }, { onError });
    else if (tx) update.mutate({ id: tx.id, patch: input }, { onError });
    else create.mutate(input, { onError });
    // Close right away: offline, the save is queued and sent when you are back online.
    router.back();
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

  const saveLabel = review ? 'Confirm and save' : tx ? 'Save changes' : direction === 'in' ? 'Save income' : direction === 'transfer' ? 'Save transfer' : 'Save expense';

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
          <Button variant="ghost" onPress={() => save()}>
            Save
          </Button>
        </Row>

        {review ? (
          <Text variant="label" tone="muted">
            {`“${review.body}”`}
          </Text>
        ) : null}

        <Segmented label="Type" value={direction} onChange={setDirection} options={directions} />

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
          <SheetRow label={direction === 'transfer' ? 'From' : 'Account'} value={accountLabel(account, banks)} onPress={() => pickAccount('Account', undefined, setAccountId)} />
          {direction === 'transfer' ? (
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
          <View style={s.row}>
            <Text style={{ width: 90 }}>Note</Text>
            <TextInput value={note} onChangeText={setNote} placeholder="Lunch" placeholderTextColor={colors.inkMuted} style={[textStyles.body, s.inlineInput]} accessibilityLabel="Note" />
          </View>
        </Panel>

        <Button variant="primary" block onPress={() => save()}>
          {saveLabel}
        </Button>
        {canMarkWithdrawal ? (
          <Button block onPress={() => save(true)}>
            Mark as cash withdrawal
          </Button>
        ) : null}
        {tx ? (
          <Button variant="danger" block onPress={confirmDelete}>
            Delete transaction
          </Button>
        ) : null}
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
