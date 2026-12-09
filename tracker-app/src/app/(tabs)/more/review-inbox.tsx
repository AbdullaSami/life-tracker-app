import { RefreshControl, View } from 'react-native';
import { Alert } from '@/lib/dialogs';
import { router } from 'expo-router';
import { formatMoney, type Category, type SmsMessage } from '@life/domain';
import { Amount, Badge, Button, Empty, LogoChip, Panel, Row, Screen, Text } from '@/components/ui';
import { QueryState } from '@/components/shell/query-state';
import { useCategories } from '@/lib/money';
import { useResolveReview, useReviewInbox } from '@/lib/review';

/** Bank messages the rules could not read. Nothing is saved until you confirm. */
export default function ReviewInboxScreen() {
  const inbox = useReviewInbox();
  const categories = useCategories();
  const items = inbox.data;

  return (
    <Screen refreshControl={<RefreshControl refreshing={inbox.isRefetching} onRefresh={() => void inbox.refetch()} />}>
      <Text variant="label" tone="muted">
        Bank messages the rules could not read. Nothing is saved until you confirm.
      </Text>
      {!items ? (
        <QueryState error={inbox.error} onRetry={() => inbox.refetch()} />
      ) : items.length === 0 ? (
        <Panel>
          <Empty>All bank messages are recorded.</Empty>
        </Panel>
      ) : (
        items.map((m) => <ReviewCard key={m.id} message={m} categories={categories.data} />)
      )}
    </Screen>
  );
}

function bestGuess(m: SmsMessage, categories?: Category[]): string {
  const s = m.suggestion;
  const category = s?.categoryId ? categories?.find((c) => c.id === s.categoryId)?.name : undefined;
  const merchant = s?.merchant ? s.merchant.replace(/\b\w+/g, (w) => w[0]! + w.slice(1).toLowerCase()) : undefined;
  const parts = [category, merchant].filter(Boolean);
  if (parts.length) return `Best guess: ${parts.join(', ')}`;
  if (s?.direction === 'in') return 'Best guess: money in';
  return s?.reason ?? 'No guess';
}

function ReviewCard({ message, categories }: { message: SmsMessage; categories?: Category[] }) {
  const resolve = useResolveReview();
  const s = message.suggestion;
  const name = message.bankName ?? message.sender;
  const canConfirm = !!(s?.amountMinor && s.accountId && s.direction && s.direction !== 'transfer');

  function confirm() {
    if (!canConfirm) return router.push({ pathname: '/review/[id]', params: { id: message.id } });
    resolve.mutate({ id: message.id, action: { action: 'confirm' } }, { onError: (e) => Alert.alert('Could not save', e.message) });
  }

  function ignore() {
    resolve.mutate({ id: message.id, action: { action: 'ignore' } }, { onError: (e) => Alert.alert('Could not ignore', e.message) });
  }

  return (
    <Panel>
      <Row between>
        <Row>
          <LogoChip label={name.length <= 4 ? name : message.sender.slice(0, 4)} tone={message.bankName ? 'lapis' : 'neutral'} />
          <Text variant="bodyMedium">{name}</Text>
        </Row>
        <Badge tone="brass">{s?.reason === 'No rule matched' || !s?.reason ? 'No rule matched' : 'Needs a look'}</Badge>
      </Row>
      <Text variant="label" tone="muted">{`“${message.body}”`}</Text>
      <Row between>
        <Text style={{ flex: 1 }}>{bestGuess(message, categories)}</Text>
        {s?.amountMinor ? <Amount minor={s.amountMinor} currency={s.currency ?? 'EGP'} direction={s.direction ?? 'out'} /> : null}
      </Row>
      {s?.reason && s.reason !== 'No rule matched' ? (
        <Text variant="label" tone="brass">
          {s.reason}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button
          variant="primary"
          size="sm"
          onPress={confirm}
          accessibilityLabel={canConfirm && s?.amountMinor ? `Confirm ${formatMoney(s.amountMinor, s.currency ?? 'EGP', { direction: s.direction })}` : 'Confirm'}
        >
          Confirm
        </Button>
        <Button size="sm" onPress={() => router.push({ pathname: '/review/[id]', params: { id: message.id } })}>
          Edit
        </Button>
        <Button variant="danger" size="sm" onPress={ignore}>
          Ignore
        </Button>
      </View>
    </Panel>
  );
}
