import { useState } from 'react';
import { computeAllowance, formatMoney } from '@life/domain';
import {
  Allowance,
  Badge,
  Banner,
  Button,
  CalendarMonth,
  CategoryRow,
  Chips,
  Field,
  Input,
  MessageRow,
  MonthStrip,
  MonthStripLabels,
  Panel,
  ProgressBar,
  Row,
  Screen,
  ScreenHeader,
  Section,
  Segmented,
  StatTile,
  Stats,
  SubscriptionRow,
  Switch,
  TaskRow,
  Text,
  TodayItem,
  TransactionRow,
} from '@/components/ui';

/** Development only: life-app-ui/mobile/home.html rebuilt with the shared components and its sample data. */
const sample = computeAllowance({
  today: '2026-12-08',
  spendableMinor: 1_200_000,
  dailySpend: {
    '2026-12-01': 30000,
    '2026-12-02': 25000,
    '2026-12-03': 165000,
    '2026-12-04': 20000,
    '2026-12-05': 30000,
    '2026-12-06': 160000,
    '2026-12-07': 30000,
  },
});

export default function DesignScreen() {
  const [done, setDone] = useState(false);
  const [kind, setKind] = useState<'out' | 'in' | 'transfer'>('out');
  const [cats, setCats] = useState<string[]>(['out']);
  const [on, setOn] = useState(true);
  return (
    <Screen>
      <ScreenHeader kicker="Tuesday, 8 December" title="Good morning, Abdulla" />

      <Allowance amountMajor={Math.floor(sample.allowanceMinor / 100)} note={`${formatMoney(sample.remainingMinor)} left for ${sample.daysLeft} days, after bills and 2,000 EGP for savings.`}>
        <MonthStrip days={sample.days} />
        <MonthStripLabels days={sample.days} />
      </Allowance>

      <Banner title="2 bank messages need checking" action="Review" href="/more/review-inbox" />
      <Banner tone="nile" title="2 new messages from your portfolio" action="Open" href="/more/messages" />

      <Section title="Today">
        <Panel>
          <TodayItem title="Work at Splendid Ads" detail="9:00 to 17:00, day 6 of 22 this month" />
          <TodayItem tone="brass" title="Call with Silver Screen client" detail="Reminder at 15:00" />
          <TodayItem tone="coral" title="Internet bill due in 3 days" detail="690 EGP from CIB ••4417" />
        </Panel>
      </Section>

      <Section title="Money this month" action={{ label: 'Details', href: '/money' }}>
        <Panel>
          <Row between>
            <Text variant="bodyMedium">4,600 of 12,000 EGP spent</Text>
            <Text variant="figure" tone="nile">
              Saving 17%
            </Text>
          </Row>
          <CategoryRow name="Food & groceries" amount="1,560 EGP · 34%" share={34} />
          <CategoryRow name="Eating out" amount="1,100 EGP · 24%" share={24} />
          <CategoryRow name="Transport" amount="830 EGP · 18%" share={18} />
        </Panel>
      </Section>

      <Section title="Tasks today" action={{ label: 'All tasks', href: '/tasks' }}>
        <Panel list>
          <TaskRow title="Send Silver Screen homepage draft" meta="Freelance · due 15:00" done={done} onToggle={setDone} />
          <TaskRow title="Fix treasury balance report" meta="Out Of The Box · overdue since Monday" overdue />
          <TaskRow title="Finish Big O section" meta="Learning · 45 min" />
        </Panel>
      </Section>

      <Section title="Learning" action={{ label: 'Courses', href: '/learning' }}>
        <Panel>
          <Row between>
            <Text variant="bodyMedium">3 of 17 courses done</Text>
            <Text variant="figure" tone="lapis">
              4.5 h this week
            </Text>
          </Row>
          <ProgressBar share={18} tone="lapis" label="Courses done" />
          <Text variant="label" tone="muted">
            Now: Master the Coding Interview, section 7 of 18
          </Text>
        </Panel>
      </Section>

      <Section title="Rows">
        <Panel list>
          <TransactionRow merchant="Carrefour Maadi" meta="CIB •••• 4821 · Food & groceries" minor={25000} direction="out" />
          <TransactionRow merchant="Splendid Ads salary" meta="NBE · Salary" minor={2_400_000} direction="in" logo={{ tone: 'nile' }} />
          <SubscriptionRow name="Netflix" meta="Monthly · CIB •••• 4821" amount="240 EGP" badge={<Badge tone="brass">Due in 3 days</Badge>} />
          <MessageRow href="/more/messages" unread name="Sara Mansour" time="10:24" subject="Website for a dental clinic · 20–40k EGP" preview="Hi Abdulla, I saw your portfolio and we need a booking site in Arabic and English…" />
        </Panel>
      </Section>

      <Section title="Controls">
        <Panel>
          <Segmented label="Kind" value={kind} onChange={setKind} options={[{ value: 'out', label: 'Expense' }, { value: 'in', label: 'Money in' }, { value: 'transfer', label: 'Transfer' }]} />
          <Chips label="Category" value={cats} onChange={setCats} options={[{ value: 'out', label: 'Eating out' }, { value: 'food', label: 'Food & groceries' }, { value: 'transport', label: 'Transport' }]} />
          <Row between>
            <Text>Bill reminders</Text>
            <Switch label="Bill reminders" value={on} onValueChange={setOn} />
          </Row>
          <Field label="Note">
            <Input placeholder="Lunch with the team" />
          </Field>
          <Stats>
            <StatTile label="Monthly" value="1,711" unit="EGP" />
            <StatTile label="Yearly" value="20,532" unit="EGP" />
          </Stats>
          <CategoryRow name="Budget at 85%" amount="1,020 of 1,200 EGP" share={85} budget />
          <Row>
            <Button variant="primary">Save</Button>
            <Button>Default</Button>
            <Button variant="ghost">Ghost</Button>
          </Row>
        </Panel>
      </Section>

      <Section title="Calendar">
        <Panel>
          <CalendarMonth
            month="2026-12-01"
            today="2026-12-08"
            states={{ '2026-12-01': 'worked', '2026-12-02': 'worked', '2026-12-03': 'leave', '2026-12-04': 'off', '2026-12-05': 'off', '2026-12-06': 'worked', '2026-12-07': 'worked', '2026-12-24': 'holiday' }}
          />
        </Panel>
      </Section>
    </Screen>
  );
}
