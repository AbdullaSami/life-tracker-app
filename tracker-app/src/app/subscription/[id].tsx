import { ActivityIndicator, ScrollView, View } from 'react-native';
import { Alert } from '@/lib/dialogs';
import { router, useLocalSearchParams } from 'expo-router';
import {
  formatDueDate,
  formatMoney,
  hasPriceChange,
  parseAmountToMinor,
  priceChangeTitle,
  subscriptionAmountLabel,
  subscriptionBadge,
  subscriptionChip,
  type MarkPaidInput,
  type Subscription,
} from '@life/domain';
import { Badge, Button, Empty, ListRow, LogoChip, Panel, Row, Section, Text } from '@/components/ui';
import { QueryState } from '@/components/shell/query-state';
import { accountLabel, categoryName, useAccounts, useBanks, useCategories } from '@/lib/money';
import { useMarkPaid, usePayments, useSaveSubscription, useSubscription, useToday, useUndoPayment } from '@/lib/subscriptions';
import { makeStyles, useTheme } from '@/theme';

/** One subscription or bill: mark it paid, its payments, price changes, pause or cancel. */
export default function SubscriptionSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sub = useSubscription(id);
  const { colors } = useTheme();
  if (sub.isPending) return <QueryState error={sub.error} onRetry={() => sub.refetch()} />;
  if (!sub.data) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, padding: 24 }}>
        <Empty>This item was deleted.</Empty>
      </View>
    );
  }
  return <Detail sub={sub.data} />;
}

function Detail({ sub }: { sub: Subscription }) {
  const today = useToday();
  const accounts = useAccounts().data;
  const banks = useBanks().data;
  const categories = useCategories().data;
  const payments = usePayments(sub.id);
  const markPaid = useMarkPaid();
  const undo = useUndoPayment();
  const save = useSaveSubscription();
  const s = useStyles();
  const { colors } = useTheme();

  const account = accounts?.find((a) => a.id === sub.accountId);
  const badge = subscriptionBadge(sub, today);
  const due = formatDueDate(sub.nextDueOn, today);
  const busy = markPaid.isPending || undo.isPending || save.isPending;
  const onError = (title: string) => (e: Error) => Alert.alert(title, e.message);
  const shown = hasPriceChange(sub) ? sub.lastChargedMinor! : sub.amountMinor;

  function pay(input: MarkPaidInput) {
    markPaid.mutate({ id: sub.id, input }, { onError: onError('Could not mark it paid') });
  }

  /** Ask for the amount (prefilled), then: just mark it, or also add the expense to Money. */
  function askPaid() {
    const canRecord = !!account;
    Alert.prompt(
      `Mark ${due} as paid`,
      sub.merchantMatch ? `A bank SMS from “${sub.merchantMatch}” marks it on its own. Mark it now if you paid another way.` : undefined,
      [
        { text: 'Cancel', style: 'cancel' },
        ...(canRecord
          ? [
              {
                text: `Paid, add to Money (${accountLabel(account, banks)})`,
                onPress: (value?: string) => withAmount(value, (amountMinor) => pay({ amountMinor, recordTransaction: true })),
              },
            ]
          : []),
        { text: 'Paid', onPress: (value?: string) => withAmount(value, (amountMinor) => pay({ amountMinor })) },
      ],
      'plain-text',
      String(shown / 100),
      'decimal-pad',
    );
  }

  function withAmount(value: string | undefined, then: (amountMinor: number) => void) {
    const amountMinor = parseAmountToMinor(value ?? '');
    if (!amountMinor) return Alert.alert('Enter the amount paid', 'For example 690 or 99.99');
    then(amountMinor);
  }

  function confirmUndo(paymentId: string) {
    Alert.alert('Undo this payment?', `${sub.name} goes back to being due. Its transaction stays in Money.`, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Undo', style: 'destructive', onPress: () => undo.mutate({ id: sub.id, paymentId }, { onError: onError('Could not undo') }) },
    ]);
  }

  function setStatus(status: Subscription['status']) {
    const run = () => save.mutate({ id: sub.id, input: { status } }, { onError: onError('Could not save') });
    if (status !== 'cancelled') return run();
    Alert.alert(`Mark ${sub.name} as cancelled?`, 'It stops counting in your totals and reminders.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Cancelled', style: 'destructive', onPress: run },
    ]);
  }

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={s.sheet}>
      <Row between>
        <Button variant="ghost" onPress={() => router.back()}>
          Close
        </Button>
        <Text variant="section" accessibilityRole="header" numberOfLines={1} style={{ flexShrink: 1 }}>
          {sub.name}
        </Text>
        <Button variant="ghost" onPress={() => router.push({ pathname: '/subscription/edit', params: { id: sub.id } })}>
          Edit
        </Button>
      </Row>

      <Row>
        <LogoChip large square label={subscriptionChip(sub.name)} src={sub.logoUrl} tone={sub.kind === 'bill' ? 'lapis' : 'neutral'} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="section">{subscriptionAmountLabel(sub)}</Text>
          <Text variant="label" tone="muted">
            {sub.cycle === 'yearly' ? 'Yearly' : 'Monthly'} {sub.kind === 'bill' ? 'bill' : 'subscription'}
          </Text>
        </View>
        <Badge tone={badge.tone}>{badge.label}</Badge>
      </Row>

      {hasPriceChange(sub) ? (
        <Panel style={{ backgroundColor: colors.coralTint }}>
          <Text variant="bodyMedium">{priceChangeTitle(sub)}</Text>
          <Text variant="label" tone="muted">
            Update the amount, or keep watching for another month.
          </Text>
          <Row>
            <Button size="sm" variant="primary" disabled={busy} onPress={() => save.mutate({ id: sub.id, input: { amountMinor: sub.lastChargedMinor! } }, { onError: onError('Could not save') })}>
              {`Update to ${formatMoney(sub.lastChargedMinor!, sub.currency)}`}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onPress={() => save.mutate({ id: sub.id, input: { lastChargedMinor: null } }, { onError: onError('Could not save') })}>
              Keep the usual
            </Button>
          </Row>
        </Panel>
      ) : null}

      <Panel list>
        <ListRow label="Next due" value={due} />
        <ListRow label="Paid from" value={account ? accountLabel(account, banks) : 'Not set'} />
        {sub.trialEndsOn ? <ListRow label="Free trial ends" value={formatDueDate(sub.trialEndsOn, today)} /> : null}
        <ListRow label="Bank SMS merchant" value={sub.merchantMatch ?? 'Not set'} />
        {sub.categoryId ? <ListRow label="Category" value={categoryName(categories, sub.categoryId) ?? '—'} /> : null}
      </Panel>

      {sub.status === 'cancelled' ? null : (
        <Button variant="primary" block disabled={busy} onPress={askPaid}>
          {`Mark ${due} as paid`}
        </Button>
      )}

      <Section title="Payments">
        {!payments.data ? (
          <ActivityIndicator color={colors.nile} accessibilityLabel="Loading payments" />
        ) : payments.data.length === 0 ? (
          <Panel>
            <Empty>No payments yet.</Empty>
          </Panel>
        ) : (
          <Panel list>
            {payments.data.map((p, i) => (
              <Row key={p.id} style={{ paddingVertical: 10 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text>{formatDueDate(p.paidOn, today)}</Text>
                  <Text variant="label" tone="muted">
                    {p.matched ? 'Matched from bank SMS' : p.transactionId ? 'Marked by hand, in Money' : 'Marked by hand'}
                  </Text>
                </View>
                <Text variant="figure">{formatMoney(p.amountMinor, p.currency)}</Text>
                {i === 0 ? (
                  <Button size="sm" variant="ghost" disabled={busy} onPress={() => confirmUndo(p.id)} accessibilityLabel={`Undo the payment of ${formatDueDate(p.paidOn, today)}`}>
                    Undo
                  </Button>
                ) : null}
              </Row>
            ))}
          </Panel>
        )}
      </Section>

      {sub.status === 'active' ? (
        <Row>
          <Button disabled={busy} onPress={() => setStatus('paused')}>
            Pause
          </Button>
          <Button variant="danger" disabled={busy} onPress={() => setStatus('cancelled')}>
            Mark as cancelled
          </Button>
        </Row>
      ) : (
        <Button block disabled={busy} onPress={() => setStatus('active')}>
          {sub.status === 'paused' ? 'Resume' : 'Resume, I still pay for it'}
        </Button>
      )}
      <Text variant="caption" tone="muted">
        Push reminders come 3 days before each due date and before a free trial ends.
      </Text>
    </ScrollView>
  );
}

const useStyles = makeStyles(() => ({
  sheet: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 40, gap: 20 },
}));
