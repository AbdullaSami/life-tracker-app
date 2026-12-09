import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, TextInput, View } from 'react-native';
import { ActionSheetIOS, Alert } from '@/lib/dialogs';
import { DateTimePicker } from '@/components/ui/date-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { currencies, parseAmountToMinor, type BillingCycle, type Subscription, type SubscriptionKind } from '@life/domain';
import { Button, Field, Icon, Input, Panel, Row, Segmented, Switch, Text } from '@/components/ui';
import { accountLabel, useAccounts, useBanks, useCategories } from '@/lib/money';
import { dateFromIso, isoFromDate, useDeleteSubscription, useSaveSubscription, useSubscription, useToday } from '@/lib/subscriptions';
import { makeStyles, textStyles, useTheme } from '@/theme';

/** Add a subscription or bill, or edit one (?id=). */
export default function SubscriptionEditSheet() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = useSubscription(id);
  if (id && !existing.data) return null; // opened from the detail sheet, so it is in the cache
  return <Form sub={existing.data} />;
}

function Form({ sub }: { sub?: Subscription }) {
  const today = useToday();
  const accounts = (useAccounts().data ?? []).filter((a) => !a.archived || a.id === sub?.accountId);
  const banks = useBanks().data;
  const categories = (useCategories().data ?? []).filter((c) => c.kind === 'expense' && (!c.archived || c.id === sub?.categoryId));
  const save = useSaveSubscription();
  const remove = useDeleteSubscription();
  const { colors } = useTheme();
  const s = useStyles();

  const [name, setName] = useState(sub?.name ?? '');
  const [kind, setKind] = useState<SubscriptionKind>(sub?.kind ?? 'subscription');
  const [amount, setAmount] = useState(sub ? String(sub.amountMinor / 100) : '');
  const [currency, setCurrency] = useState<Subscription['currency']>(sub?.currency ?? 'EGP');
  const [varies, setVaries] = useState(sub?.amountVaries ?? false);
  const [cycle, setCycle] = useState<BillingCycle>(sub?.cycle ?? 'monthly');
  const [nextDueOn, setNextDueOn] = useState(sub?.nextDueOn ?? today);
  const [trial, setTrial] = useState(!!sub?.trialEndsOn);
  const [trialEndsOn, setTrialEndsOn] = useState(sub?.trialEndsOn ?? sub?.nextDueOn ?? today);
  const [accountId, setAccountId] = useState<string | null>(sub?.accountId ?? null);
  const [categoryId, setCategoryId] = useState<string | null>(sub?.categoryId ?? null);
  const [merchantMatch, setMerchantMatch] = useState(sub?.merchantMatch ?? '');

  const account = accounts.find((a) => a.id === accountId);
  const category = categories.find((c) => c.id === categoryId);

  function pick<T>(title: string, options: { label: string; value: T }[], set: (v: T) => void) {
    ActionSheetIOS.showActionSheetWithOptions({ title, options: [...options.map((o) => o.label), 'Cancel'], cancelButtonIndex: options.length, tintColor: colors.nile }, (i) => {
      const o = options[i];
      if (o) set(o.value);
    });
  }

  function submit() {
    const amountMinor = parseAmountToMinor(amount);
    if (!name.trim()) return Alert.alert('Enter a name', 'For example Netflix or Electricity');
    if (!amountMinor) return Alert.alert(varies ? 'Enter about how much it usually is' : 'Enter the amount', 'For example 240 or 99.99');
    save.mutate(
      {
        id: sub?.id,
        input: {
          name: name.trim(),
          kind,
          // Sending the same amount again would forget a price change: only send it when it changed.
          amountMinor: sub && amountMinor === sub.amountMinor ? undefined : amountMinor,
          currency,
          amountVaries: varies,
          cycle,
          nextDueOn,
          trialEndsOn: trial ? trialEndsOn : null,
          accountId,
          categoryId,
          merchantMatch: merchantMatch.trim() || null,
        },
      },
      { onSuccess: () => router.back(), onError: (e) => Alert.alert('Could not save', e.message) },
    );
  }

  function confirmDelete() {
    if (!sub) return;
    Alert.alert(`Delete ${sub.name}?`, 'Its payment history goes too. Its transactions stay in Money.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          remove.mutate(sub.id, {
            onSuccess: () => router.dismissAll(),
            onError: (e) => Alert.alert('Could not delete', e.message),
          }),
      },
    ]);
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
        <Row between>
          <Button variant="ghost" onPress={() => router.back()}>
            Cancel
          </Button>
          <Text variant="section" accessibilityRole="header">
            {sub ? 'Edit' : 'Add subscription or bill'}
          </Text>
          <Button variant="ghost" onPress={submit} disabled={save.isPending}>
            Save
          </Button>
        </Row>

        <Field label="Name">
          <Input value={name} onChangeText={setName} placeholder="Netflix" autoFocus={!sub} accessibilityLabel="Name" />
        </Field>

        <Segmented
          label="Type"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'subscription', label: 'Subscription' },
            { value: 'bill', label: 'Bill' },
          ]}
        />

        <View style={s.amount}>
          {varies ? (
            <Text variant="section" tone="muted">
              ~
            </Text>
          ) : null}
          <TextInput
            value={amount}
            onChangeText={setAmount}
            placeholder="0"
            placeholderTextColor={colors.inkMuted}
            keyboardType="decimal-pad"
            accessibilityLabel={`Amount in ${currency}`}
            style={[textStyles.display, s.amountInput]}
            maxFontSizeMultiplier={1.3}
          />
          <Pressable onPress={() => pick('Currency', currencies.map((c) => ({ label: c, value: c })), setCurrency)} accessibilityRole="button" accessibilityLabel={`Currency: ${currency}. Change`}>
            <Text variant="section" tone="nile">
              {currency}
            </Text>
          </Pressable>
        </View>

        <Segmented
          label="Cycle"
          value={cycle}
          onChange={setCycle}
          options={[
            { value: 'monthly', label: 'Monthly' },
            { value: 'yearly', label: 'Yearly' },
          ]}
        />

        <Panel list>
          <View style={s.row}>
            <Text style={{ flex: 1 }}>Next due</Text>
            <DateTimePicker
              value={dateFromIso(nextDueOn)}
              mode="date"
              display="compact"
              onChange={(_, d) => d && setNextDueOn(isoFromDate(d))}
              accentColor={colors.nile}
              accessibilityLabel="Next due date"
            />
          </View>
          <View style={s.row}>
            <View style={{ flex: 1 }}>
              <Text>The amount varies</Text>
              <Text variant="caption" tone="muted">
                Electricity, water: any amount counts
              </Text>
            </View>
            <Switch value={varies} onValueChange={setVaries} label="The amount varies" />
          </View>
          <View style={s.row}>
            <Text style={{ flex: 1 }}>Free trial</Text>
            <Switch value={trial} onValueChange={setTrial} label="Free trial" />
          </View>
          {trial ? (
            <View style={s.row}>
              <Text style={{ flex: 1 }}>Trial ends</Text>
              <DateTimePicker
                value={dateFromIso(trialEndsOn)}
                mode="date"
                display="compact"
                onChange={(_, d) => d && setTrialEndsOn(isoFromDate(d))}
                accentColor={colors.nile}
                accessibilityLabel="Trial end date"
              />
            </View>
          ) : null}
          <SheetRow
            label="Paid from"
            value={account ? accountLabel(account, banks) : 'Not set'}
            onPress={() => pick('Paid from', [{ label: 'Not set', value: null as string | null }, ...accounts.map((a) => ({ label: accountLabel(a, banks), value: a.id as string | null }))], setAccountId)}
          />
          <SheetRow
            label="Category"
            value={category?.name ?? 'None'}
            onPress={() => pick('Category', [{ label: 'None', value: null as string | null }, ...categories.map((c) => ({ label: c.name, value: c.id as string | null }))], setCategoryId)}
          />
        </Panel>

        <Field label="Merchant in the bank SMS">
          <Input value={merchantMatch} onChangeText={setMerchantMatch} placeholder="NETFLIX" autoCapitalize="characters" accessibilityLabel="Merchant in the bank SMS" />
        </Field>
        <Text variant="caption" tone="muted">
          A bank SMS with this merchant and the amount (±10%) marks it paid on its own.
        </Text>

        <Button variant="primary" block onPress={submit} disabled={save.isPending}>
          {sub ? 'Save changes' : 'Add'}
        </Button>
        {sub ? (
          <Button variant="danger" block onPress={confirmDelete} disabled={remove.isPending}>
            Delete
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
}));
