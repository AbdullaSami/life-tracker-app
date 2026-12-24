import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  adjustmentLabel,
  changeTitle,
  formatDayTime,
  formatMoney,
  parseAmountToMinor,
  reconcileCauseText,
  reconcileHeadline,
  reconcileNoCauseText,
  snapshotLine,
  type ReconcileCheck,
} from '@life/domain';
import { ActionSheetIOS, Alert } from '@/lib/dialogs';
import { Button, Field, Input, Panel, Row, Text } from '@/components/ui';
import { TransactionItem } from '@/components/money/transaction-item';
import { historyLookups, useAccounts, useBanks, useCategories, useCheckReconcile, useReconcile, useUndoChange } from '@/lib/money';
import { makeStyles, useTheme } from '@/theme';

/**
 * Cash check: count the cash you have, see how far the balance is from it and what may explain it, then fix
 * a transaction or record a balance adjustment (not counted as income or spending).
 */
export default function CashCheckSheet() {
  const { accountId } = useLocalSearchParams<{ accountId?: string }>();
  const s = useStyles();
  const { colors } = useTheme();
  const accounts = useAccounts().data;
  const banks = useBanks().data;
  const categories = useCategories().data;
  const cash = (accounts ?? []).filter((a) => a.kind === 'cash' && !a.archived);
  const [picked, setPicked] = useState(accountId);
  const account = cash.find((a) => a.id === picked) ?? cash[0];
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [result, setResult] = useState<ReconcileCheck | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const check = useCheckReconcile();
  const reconcile = useReconcile();
  const undo = useUndoChange();
  const lookups = historyLookups(accounts, banks, categories);
  const busy = check.isPending || reconcile.isPending || undo.isPending;

  if (!account) {
    return (
      <View style={[s.sheet, { flex: 1, backgroundColor: colors.bg }]}>
        <Text tone="muted">{accounts ? 'Add a cash account first, on the dashboard under Banks and accounts.' : 'Loading…'}</Text>
      </View>
    );
  }
  const m = (minor: number) => formatMoney(minor, account.currency);

  function run(counted = parseAmountToMinor(amount, account!.currency)) {
    setDone(null);
    if (counted === null) return Alert.alert('Check the amount', 'Type the cash you have, like 1,019.');
    check.mutate({ accountId: account!.id, countedMinor: counted }, { onSuccess: setResult, onError: (e) => Alert.alert('Could not check', e.message) });
  }

  function pickAccount() {
    const labels = [...cash.map((a) => a.name), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Account', options: labels, cancelButtonIndex: labels.length - 1, tintColor: colors.nile }, (i) => {
      if (i < cash.length) {
        setPicked(cash[i]!.id);
        setResult(null);
      }
    });
  }

  function adjust() {
    if (!result) return;
    reconcile.mutate(
      { accountId: account!.id, countedMinor: result.countedMinor, note: note.trim() || null },
      {
        onSuccess: (r) => {
          setDone(`${account!.name} is now ${m(r.balanceMinor)}. The adjustment is in your transactions, and isn't counted as income or spending.`);
          setResult(null);
          setAmount('');
          setNote('');
        },
        onError: (e) => Alert.alert('Could not save', e.message),
      },
    );
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
        <Row between>
          <Button variant="ghost" onPress={() => router.back()}>
            Close
          </Button>
          <Text variant="section" accessibilityRole="header">
            Cash check
          </Text>
          <View style={{ width: 56 }} />
        </Row>

        <Text variant="label" tone="muted">
          Count the cash you have and type it here. The app compares it with the balance and looks for what explains any difference.
        </Text>

        {cash.length > 1 ? (
          <Panel list>
            <Pressable onPress={pickAccount} accessibilityRole="button" accessibilityLabel={`Account: ${account.name}`} style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
              <Text style={{ flex: 1 }}>Account</Text>
              <Text tone="muted">{account.name}</Text>
            </Pressable>
          </Panel>
        ) : null}

        <Field label={`Cash you have (${account.currency})`}>
          <Input value={amount} onChangeText={setAmount} placeholder="1,019" keyboardType="decimal-pad" autoFocus accessibilityLabel={`Cash you have in ${account.currency}`} onSubmitEditing={() => run()} />
        </Field>
        <Button variant="primary" block disabled={busy || !amount.trim()} onPress={() => run()}>
          {check.isPending ? 'Checking…' : 'Check'}
        </Button>

        {done ? (
          <Text variant="label" tone="nile" accessibilityLiveRegion="polite">
            {done}
          </Text>
        ) : null}

        {result ? (
          <View style={{ gap: 16 }} accessibilityLiveRegion="polite">
            <View style={{ gap: 4 }}>
              <Text variant="bodyMedium">{reconcileHeadline(result.differenceMinor, result.currency)}</Text>
              <Text variant="label" tone="muted">{`The app shows ${m(result.balanceMinor)}. You counted ${m(result.countedMinor)}.`}</Text>
            </View>

            {result.differenceMinor !== 0 ? (
              <>
                {result.causes.length === 0 ? (
                  <Text variant="label">{reconcileNoCauseText(result.differenceMinor)}</Text>
                ) : (
                  <View style={{ gap: 12 }}>
                    <Text variant="label" tone="muted">{`What may explain it, from the last ${result.days} days. Tap one to fix or delete it, then check again.`}</Text>
                    {result.causes.map((c) => (
                      <Panel key={`${c.kind}:${c.change?.id ?? c.transaction.id}`} list>
                        <Text variant="label" style={{ paddingTop: 10 }}>
                          {reconcileCauseText(c, result.differenceMinor, result.currency)}
                        </Text>
                        {c.change ? (
                          <Text variant="label" tone="muted">{`${changeTitle(c.change)}, ${formatDayTime(c.change.changedAt)}: ${snapshotLine(c.change.after ?? c.change.before!, lookups)}`}</Text>
                        ) : null}
                        {c.change && !c.change.after ? null : <TransactionItem tx={c.transaction} accounts={accounts} categories={categories} />}
                        {c.other ? <TransactionItem tx={c.other} accounts={accounts} categories={categories} /> : null}
                        {c.change?.canUndo ? (
                          <View style={{ paddingBottom: 10, alignItems: 'flex-start' }}>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={busy}
                              onPress={() => undo.mutate(c.change!.id, { onSuccess: () => run(result.countedMinor), onError: (e) => Alert.alert('Could not undo', e.message) })}
                            >
                              Undo this change
                            </Button>
                          </View>
                        ) : null}
                      </Panel>
                    ))}
                  </View>
                )}

                <View style={{ gap: 12 }}>
                  <Text variant="label" tone="muted">
                    {`Or record an adjustment, so the balance becomes ${m(result.countedMinor)}. It changes the balance only, and isn't counted as income, spending or saved.`}
                  </Text>
                  <Field label="Note (optional)">
                    <Input value={note} onChangeText={setNote} maxLength={300} placeholder="Lost, or spent without recording" accessibilityLabel="Note for the adjustment" />
                  </Field>
                  <Button variant="primary" block disabled={busy} onPress={adjust}>
                    {adjustmentLabel(result.differenceMinor, result.currency)}
                  </Button>
                  <Button block variant="ghost" disabled={busy} onPress={() => run(result.countedMinor)}>
                    Check again
                  </Button>
                </View>
              </>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles(() => ({
  sheet: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 40, gap: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 48 },
}));
