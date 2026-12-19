import { RefreshControl, View } from 'react-native';
import { useUser } from '@clerk/expo';
import { describeGoal, formatLongDay, formatMoney, greeting } from '@life/domain';
import { Allowance, Banner, CategoryRow, Empty, MonthStrip, MonthStripLabels, Panel, ProgressBar, Row, Screen, ScreenHeader, Section, TaskRow, Text, TodayItem } from '@/components/ui';
import { QueryState } from '@/components/shell/query-state';
import { useDashboard, useToggleTask } from '@/lib/dashboard';
import { messagesPath } from '@/lib/paths';

export default function HomeScreen() {
  const { user } = useUser();
  const dashboard = useDashboard();
  const toggle = useToggleTask();
  const d = dashboard.data;
  const name = user?.firstName ? `, ${user.firstName}` : '';

  if (!d) {
    return (
      <Screen>
        <ScreenHeader title={`${greeting(new Date().getHours())}${name}`} />
        <QueryState error={dashboard.error} onRetry={() => dashboard.refetch()} />
      </Screen>
    );
  }

  const a = d.allowance;
  const m = (minor: number) => formatMoney(minor, d.money.currency);
  const note =
    a.spendableMinor === 0
      ? 'Set your expected income on the dashboard (Money, Edit budgets) to see what is safe to spend.'
      : a.remainingMinor < 0
        ? `${m(-a.remainingMinor)} over this month's spending money.`
        : `${m(a.remainingMinor)} left for ${a.daysLeft} ${a.daysLeft === 1 ? 'day' : 'days'}, after bills and ${m(a.savingsMinor)} for savings.`;
  const l = d.learning;

  return (
    <Screen refreshControl={<RefreshControl refreshing={dashboard.isRefetching} onRefresh={() => void dashboard.refetch()} />}>
      <ScreenHeader kicker={formatLongDay(d.today)} title={`${greeting(d.hour)}${name}`} />

      <Allowance amountMajor={Math.floor(a.allowanceMinor / 100)} currency={a.currency} note={note}>
        <MonthStrip days={a.days} />
        <MonthStripLabels days={a.days} />
      </Allowance>

      {d.reviewCount > 0 ? (
        <Banner title={`${d.reviewCount} bank ${d.reviewCount === 1 ? 'message needs' : 'messages need'} checking`} action="Review" href="/more/review-inbox" />
      ) : null}
      {d.newMessages.count > 0 ? (
        <Banner tone="nile" title={`${d.newMessages.count} new ${d.newMessages.count === 1 ? 'message' : 'messages'} from your portfolio`} action="Open" href={messagesPath} />
      ) : null}

      <Section title="Today">
        <Panel>
          {d.agenda.length === 0 ? (
            <Empty>Nothing scheduled today.</Empty>
          ) : (
            d.agenda.map((item, i) => <TodayItem key={`${item.kind}-${item.id ?? i}`} tone={item.tone} title={item.title} detail={item.detail} />)
          )}
        </Panel>
      </Section>

      <Section title="Money this month" action={{ label: 'Details', href: '/money' }}>
        <Panel>
          <Row between>
            <Text variant="bodyMedium" style={{ flexShrink: 1 }}>
              {formatMoney(d.money.spentMinor, d.money.currency, { currency: false })} of {m(d.money.spendableMinor)} spent
            </Text>
            {d.money.savingRatePercent > 0 ? (
              <Text variant="figure" tone="nile">
                Saving {d.money.savingRatePercent}%
              </Text>
            ) : null}
          </Row>
          {d.money.topCategories.slice(0, 3).map((c) => (
            <CategoryRow key={c.categoryId ?? 'none'} name={c.name} amount={`${m(c.spentMinor)} · ${c.sharePercent}%`} share={c.sharePercent} />
          ))}
        </Panel>
      </Section>

      <Section title="Tasks today" action={{ label: 'All tasks', href: '/tasks' }}>
        {d.tasksToday.length === 0 ? (
          <Panel>
            <Empty>Nothing due today.</Empty>
          </Panel>
        ) : (
          <Panel list>
            {d.tasksToday.map((t) => (
              <TaskRow key={t.id} title={t.title} meta={t.meta} done={t.done} overdue={t.overdue} phone={t.ctaPhone} phoneLabel={t.ctaLabel} onToggle={(done) => toggle.mutate({ id: t.id, done })} />
            ))}
          </Panel>
        )}
      </Section>

      {l.total > 0 ? (
        <Section title="Learning" action={{ label: 'Courses', href: '/learning' }}>
          <Panel>
            <Row between>
              <Text variant="bodyMedium">
                {l.done} of {l.total} courses done
              </Text>
              <Text variant="figure" tone="lapis">
                {Math.round((l.minutesThisWeek / 60) * 10) / 10} h this week
              </Text>
            </Row>
            <ProgressBar share={(l.done / l.total) * 100} tone="lapis" label="Courses done" />
            {l.current ? (
              <Text variant="label" tone="muted">
                Now: {l.current.title}
                {l.current.notes ? `, ${l.current.notes.charAt(0).toLowerCase()}${l.current.notes.slice(1)}` : ''}
              </Text>
            ) : null}
          </Panel>
        </Section>
      ) : null}

      {d.savingsGoals.length > 0 ? (
        <Section title="Savings goals" action={{ label: 'Money', href: '/money' }}>
          <Panel>
            {d.savingsGoals.map((g) => (
              <View key={g.id} style={{ gap: 8 }}>
                <Row between>
                  <Text variant="bodyMedium">{g.name}</Text>
                  <Text variant="figure" tone="muted">
                    {formatMoney(g.savedMinor, g.currency, { currency: false })} of {formatMoney(g.targetMinor, g.currency, { currency: false })}
                  </Text>
                </Row>
                <ProgressBar share={g.progressPercent} tone="brass" label={g.name} />
                <Text variant="label" tone="muted">
                  {describeGoal(g)}
                </Text>
              </View>
            ))}
          </Panel>
        </Section>
      ) : null}
    </Screen>
  );
}
