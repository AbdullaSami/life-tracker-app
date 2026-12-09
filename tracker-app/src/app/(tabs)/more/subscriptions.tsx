import { useState } from 'react';
import { Pressable, RefreshControl } from 'react-native';
import { router, Stack as RouterStack } from 'expo-router';
import {
  daysBetween,
  DUE_SOON_DAYS,
  dueInLabel,
  formatDayMonth,
  formatDueDate,
  formatMoney,
  hasPriceChange,
  priceChangeTitle,
  subscriptionAmountLabel,
  subscriptionBadge,
  subscriptionChip,
  subscriptionMeta,
  type IsoDate,
  type Subscription,
} from '@life/domain';
import { Badge, Banner, Empty, Icon, Panel, Screen, Section, Segmented, StatTile, Stats, SubscriptionRow, type Tone } from '@/components/ui';
import { QueryState } from '@/components/shell/query-state';
import { accountLabel, useAccounts, useBanks } from '@/lib/money';
import { useSubscriptions, useSubscriptionsOverview, useToday } from '@/lib/subscriptions';

type Show = 'upcoming' | 'all' | 'paid';

const chipTone = (s: Subscription): Tone => (s.status !== 'active' ? 'neutral' : hasPriceChange(s) ? 'coral' : s.kind === 'bill' ? 'lapis' : 'neutral');
const open = (id: string) => router.push({ pathname: '/subscription/[id]', params: { id } });

/** Subscriptions and bills: what it costs, what is due in the next 30 days, what was paid. */
export default function SubscriptionsScreen() {
  const [view, setView] = useState<Show>('upcoming');
  const subs = useSubscriptions();
  const overview = useSubscriptionsOverview();
  const accounts = useAccounts().data;
  const banks = useBanks().data;
  const today = useToday();

  const refreshing = subs.isRefetching || overview.isRefetching;
  const refresh = () => void Promise.all([subs.refetch(), overview.refetch()]);
  const all = subs.data ?? [];
  const active = all.filter((s) => s.status === 'active');
  const byId = new Map(all.map((s) => [s.id, s]));
  const o = overview.data;

  const row = (s: Subscription) => {
    const badge = subscriptionBadge(s, today);
    const account = accounts?.find((a) => a.id === s.accountId);
    return (
      <SubscriptionRow
        key={s.id}
        name={s.name}
        meta={subscriptionMeta(s, today, account ? accountLabel(account, banks) : null)}
        amount={subscriptionAmountLabel(s)}
        badge={<Badge tone={badge.tone} accessibilityLabel={badge.label}>{badge.short}</Badge>}
        logo={{ label: subscriptionChip(s.name), tone: chipTone(s), src: s.logoUrl }}
        onPress={() => open(s.id)}
      />
    );
  };

  // Next 30 days: each item once, at its next due date (the overview lists every due date).
  const soonIds = [...new Set(o?.upcoming.map((u) => u.subscriptionId) ?? [])];
  const soon = soonIds.map((id) => byId.get(id)).filter((s): s is Subscription => !!s && s.status === 'active');
  const later = active.filter((s) => !soonIds.includes(s.id));

  return (
    <Screen refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      <RouterStack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={() => router.push('/subscription/edit')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Add subscription or bill">
              <Icon name="plus" color="nile" />
            </Pressable>
          ),
        }}
      />

      {o ? (
        <Stats>
          <StatTile label="Per month" value={formatMoney(o.monthlyTotalMinor, o.currency, { currency: false, decimals: 'never' })} unit={o.currency} />
          <StatTile label="Per year" value={formatMoney(o.yearlyTotalMinor, o.currency, { currency: false, decimals: 'never' })} unit={o.currency} />
          <StatTile label="Next 30 days" value={String(o.next30.count)} unit={o.next30.count === 1 ? 'item' : 'items'} />
        </Stats>
      ) : null}

      <Banners subs={active} today={today} />

      <Segmented
        label="Show"
        value={view}
        onChange={setView}
        options={[
          { value: 'upcoming', label: 'Upcoming' },
          { value: 'all', label: 'All' },
          { value: 'paid', label: 'Paid' },
        ]}
      />

      {!subs.data ? (
        <QueryState error={subs.error} onRetry={() => subs.refetch()} />
      ) : all.length === 0 ? (
        <Panel>
          <Empty>{'No subscriptions or bills yet.\nTap + to add Netflix, iCloud or your internet bill.'}</Empty>
        </Panel>
      ) : view === 'upcoming' ? (
        <>
          <Section title="Next 30 days">
            {soon.length ? <Panel list>{soon.map(row)}</Panel> : <Panel><Empty>Nothing due in the next 30 days.</Empty></Panel>}
          </Section>
          {later.length ? (
            <Section title="Later">
              <Panel list>{later.map(row)}</Panel>
            </Section>
          ) : null}
        </>
      ) : view === 'all' ? (
        <>
          <Panel list>{active.map(row)}</Panel>
          {all.length > active.length ? (
            <Section title="Paused and cancelled">
              <Panel list>{all.filter((s) => s.status !== 'active').map(row)}</Panel>
            </Section>
          ) : null}
        </>
      ) : (
        <Section title="Last 90 days">
          {o?.recentPayments.length ? (
            <Panel list>
              {o.recentPayments.map((p) => {
                const s = byId.get(p.subscriptionId);
                return (
                  <SubscriptionRow
                    key={p.id}
                    name={s?.name ?? 'Deleted item'}
                    meta={`Paid ${formatDueDate(p.paidOn, today)} · ${p.matched ? 'matched from bank SMS' : 'marked by hand'}`}
                    amount={formatMoney(p.amountMinor, p.currency)}
                    badge={<Badge tone="nile">Paid</Badge>}
                    logo={{ label: subscriptionChip(s?.name ?? '?'), tone: s ? chipTone(s) : 'neutral', src: s?.logoUrl }}
                    onPress={s ? () => open(s.id) : undefined}
                  />
                );
              })}
            </Panel>
          ) : (
            <Panel>
              <Empty>No payments in the last 90 days.</Empty>
            </Panel>
          )}
        </Section>
      )}
    </Screen>
  );
}

/** Only when something needs you: a price change, an unpaid due date, a free trial ending. */
function Banners({ subs, today }: { subs: Subscription[]; today: IsoDate }) {
  const banners = [
    ...subs.filter(hasPriceChange).map((s) => (
      <Banner
        key={`p${s.id}`}
        tone="coral"
        title={priceChangeTitle(s, { withDate: false })}
        sub={s.lastPaidOn ? `Last charged on ${formatDayMonth(s.lastPaidOn)}.` : undefined}
        action="Update"
        href={{ pathname: '/subscription/[id]', params: { id: s.id } }}
      />
    )),
    ...subs
      .filter((s) => !(s.trialEndsOn && s.trialEndsOn >= today) && s.nextDueOn < today)
      .map((s) => (
        <Banner
          key={`l${s.id}`}
          tone="coral"
          title={`${s.name}: ${dueInLabel(s.nextDueOn, today).toLowerCase()}`}
          sub={`${subscriptionAmountLabel(s)}, no matching bank SMS yet.`}
          action="Paid?"
          href={{ pathname: '/subscription/[id]', params: { id: s.id } }}
        />
      )),
    ...subs
      .filter((s) => s.trialEndsOn && s.trialEndsOn >= today && daysBetween(today, s.trialEndsOn) <= DUE_SOON_DAYS)
      .map((s) => (
        <Banner
          key={`t${s.id}`}
          title={`${s.name} free trial ends ${formatDueDate(s.trialEndsOn!, today)}`}
          sub={`Cancel before then, or it costs ${formatMoney(s.amountMinor, s.currency)} ${s.cycle}.`}
          href={{ pathname: '/subscription/[id]', params: { id: s.id } }}
        />
      )),
  ];
  return <>{banners.slice(0, 3)}</>;
}
