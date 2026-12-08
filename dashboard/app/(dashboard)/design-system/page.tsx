import { formatMoney } from "@life/domain";
import {
  AllowanceBand,
  Badge,
  Banner,
  Button,
  CalendarMonth,
  CategoryRow,
  Legend,
  MessageRow,
  PageHeader,
  Panel,
  ProgressBar,
  Section,
  StatTile,
  Stats,
  SubscriptionRow,
  TaskRow,
  TodayItem,
  TransactionRow,
} from "@/components/ui";
import { ControlsDemo } from "./controls";
import { sampleAllowance, sampleCategories, sampleMessages, sampleTasks } from "./sample";

export const metadata = { title: "Design system" };

/**
 * Every shared component with the life-app-ui sample data.
 * Compare with life-app-ui/dashboard/overview.html.
 */
export default function DesignSystemPage() {
  const a = sampleAllowance;
  return (
    <>
      <PageHeader
        kicker="Tuesday, 8 December"
        title="Good morning, Abdulla"
        actions={
          <>
            <Button>Add task</Button>
            <Button variant="primary" icon="plus">
              Add transaction
            </Button>
          </>
        }
      />

      <AllowanceBand
        amountMajor={Math.floor(a.allowanceMinor / 100)}
        note={`${formatMoney(a.remainingMinor)} left for ${a.daysLeft} days, after bills and 2,000 EGP for savings.`}
        days={a.days}
      />

      <div className="grid-3">
        <Section title="Money this month" action={{ label: "Open Money", href: "/money" }}>
          <Panel padded>
            <div className="row-between">
              <span className="t-body-m">4,600 of 12,000 EGP spent</span>
              <span className="t-figure c-nile">Saving 17%</span>
            </div>
            {sampleCategories.map((c) => (
              <CategoryRow key={c.name} name={c.name} amount={`${formatMoney(c.minor)} · ${c.share}%`} share={c.share} />
            ))}
          </Panel>
        </Section>

        <Section title="Waiting for you" action={{ label: "2 new messages", href: "/messages" }}>
          <Panel padded>
            <Banner title="2 bank messages to check" action="Review" href="/review-inbox" />
            <div className="panel--list stack">
              {sampleMessages.map((m) => (
                <MessageRow key={m.name} href="/messages" unread {...m} />
              ))}
            </div>
          </Panel>
        </Section>

        <Section title="Today">
          <Panel padded>
            <TodayItem title="Work at Splendid Ads" detail="9:00 to 17:00 · day 6 of 22" />
            <TodayItem title="Out Of The Box" detail="Evening shift, 19:00 to 22:00" />
            <TodayItem tone="brass" title="Call with Silver Screen client" detail="Reminder at 15:00" />
            <TodayItem tone="coral" title="Internet bill, WE" detail="Due in 3 days · 690 EGP" />
          </Panel>
        </Section>
      </div>

      <div className="grid-3">
        <Section title="Tasks today" action={{ label: "All tasks", href: "/tasks" }}>
          <Panel list>
            {sampleTasks.map((t) => (
              <TaskRow key={t.title} {...t} />
            ))}
          </Panel>
        </Section>

        <Section title="Learning" action={{ label: "17 courses", href: "/learning" }}>
          <Panel padded>
            <div className="row-between">
              <span className="t-body-m">3 of 17 courses done</span>
              <span className="t-figure c-lapis">4.5 h this week</span>
            </div>
            <ProgressBar share={18} tone="lapis" label="Courses done" />
            <div className="row-between">
              <span className="t-body">Phase 1: CS foundations</span>
              <span className="t-label muted">3 of 7</span>
            </div>
            <div className="row-between">
              <span className="t-body">Phase 2: Engineering craft</span>
              <span className="t-label muted">Not started</span>
            </div>
          </Panel>
        </Section>

        <Section title="Savings goals" action={{ label: "Manage", href: "/money" }}>
          <Panel padded>
            <div className="stack stack-8">
              <div className="row-between">
                <span className="t-body-m">Emergency fund</span>
                <span className="t-figure muted">18,000 of 60,000 EGP</span>
              </div>
              <ProgressBar share={30} tone="brass" label="Emergency fund" />
              <span className="t-label muted">Reached by Aug 2027 at 2,000 EGP a month</span>
            </div>
          </Panel>
        </Section>
      </div>

      <h2 className="t-screen" style={{ marginTop: 24 }}>
        Components
      </h2>

      <div className="grid-3">
        <Section title="Rows">
          <Panel list>
            <TransactionRow merchant="Carrefour Maadi" meta="CIB •••• 4821 · Food & groceries" minor={25000} direction="out" />
            <TransactionRow merchant="Splendid Ads salary" meta="NBE · Salary" minor={2_400_000} direction="in" logo={{ tone: "nile" }} />
            <TransactionRow merchant="To savings" meta="NBE → CIB" minor={200000} direction="transfer" />
            <SubscriptionRow name="Netflix" meta="Monthly · CIB •••• 4821" amount="240 EGP" badge={<Badge tone="brass">Due in 3 days</Badge>} />
          </Panel>
        </Section>

        <Section title="Badges, banners, stats">
          <Panel padded>
            <div className="chips">
              <Badge>Neutral</Badge>
              <Badge tone="nile">Paid</Badge>
              <Badge tone="brass">Due soon</Badge>
              <Badge tone="coral">Overdue</Badge>
              <Badge tone="lapis">In progress</Badge>
            </div>
            <Banner tone="coral" title="Eating out is at 92% of its budget" sub="1,100 of 1,200 EGP" action="View" />
            <Banner tone="nile" title="Netflix was paid" sub="Matched to a CIB SMS" />
            <Stats>
              <StatTile label="Monthly" value="2,140" unit="EGP" />
              <StatTile label="Yearly" value="25,680" unit="EGP" />
            </Stats>
            <CategoryRow name="Budget at 85%" amount="1,020 of 1,200 EGP" share={85} budget />
          </Panel>
        </Section>

        <Section title="Controls">
          <Panel padded>
            <ControlsDemo />
            <div className="row">
              <Button variant="primary">Primary</Button>
              <Button>Default</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="danger" size="sm">
                Danger
              </Button>
            </div>
          </Panel>
        </Section>
      </div>

      <Section title="Calendar">
        <Panel padded>
          <CalendarMonth
            label="December 2026 work days"
            month="2026-12-01"
            today="2026-12-08"
            large
            states={{
              "2026-12-01": "worked",
              "2026-12-02": "worked",
              "2026-12-03": "leave",
              "2026-12-06": "worked",
              "2026-12-07": "worked",
              "2026-12-04": "off",
              "2026-12-05": "off",
              "2026-12-24": "holiday",
            }}
          />
          <Legend
            items={[
              { label: "Worked", color: "var(--color-nile-tint)" },
              { label: "Leave", color: "var(--color-brass-tint)" },
              { label: "Holiday", color: "var(--color-lapis-tint)" },
            ]}
          />
        </Panel>
      </Section>
    </>
  );
}
