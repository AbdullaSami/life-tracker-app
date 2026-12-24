import { Suspense } from "react";
import { io } from "next/cache";
import { describeGoal, formatLongDay, formatMoney, greeting } from "@life/domain";
import { AllowanceBand, Banner, Button, CategoryRow, Empty, MessageRow, PageHeader, Panel, ProgressBar, Section, TodayItem } from "@/components/ui";
import { getDashboard } from "@/lib/dashboard";
import { listCollections } from "@/lib/collections";
import { listProjects } from "@/lib/tasks";
import { accountOptions, listCategories, listSettleableExpenses } from "@/lib/money";
import { getSettings } from "@/lib/settings";
import { firstName } from "@/lib/user";
import { AddTransactionButton, TransactionEditorProvider } from "./money/transaction-editor";
import { OverviewTasks } from "./overview-tasks";

export const metadata = { title: "Overview" };

export default function OverviewPage() {
  return (
    <Suspense fallback={<PageHeader title="Overview" />}>
      <Overview />
    </Suspense>
  );
}

function messageTime(iso: string, today: string, tz: string): string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(iso));
  if (day === today) return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return day === d.toISOString().slice(0, 10) ? "Yesterday" : new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "numeric", month: "short" }).format(new Date(iso));
}

async function Overview() {
  await io();
  const [d, settings, accounts, categories, name, projects, payments, settleable] = await Promise.all([
    getDashboard(),
    getSettings(),
    accountOptions(),
    listCategories(),
    firstName(),
    listProjects(),
    listCollections({ openOnly: true }),
    listSettleableExpenses(),
  ]);
  const tz = settings.timezone;
  const a = d.allowance;
  const m = (minor: number) => formatMoney(minor, d.money.currency);
  const note =
    a.spendableMinor === 0
      ? "Set your expected monthly income under Money, Edit budgets, to see what is safe to spend."
      : a.remainingMinor < 0
        ? `${m(-a.remainingMinor)} over this month's spending money.`
        : `${m(a.remainingMinor)} left for ${a.daysLeft} ${a.daysLeft === 1 ? "day" : "days"}, after bills and ${m(a.savingsMinor)} for savings.`;
  const l = d.learning;

  return (
    <TransactionEditorProvider accounts={accounts.filter((x) => !x.archived)} categories={categories} timezone={tz} projects={projects} payments={payments} settleable={settleable}>
      <PageHeader
        kicker={formatLongDay(d.today)}
        title={`${greeting(d.hour)}${name ? `, ${name}` : ""}`}
        actions={
          <>
            <Button href="/tasks">Add task</Button>
            <AddTransactionButton />
          </>
        }
      />

      <AllowanceBand amountMajor={Math.floor(a.allowanceMinor / 100)} currency={a.currency} note={note} days={a.days} />

      <div className="grid-3">
        <Section title="Money this month" action={{ label: "Open Money", href: "/money" }}>
          <Panel padded>
            <div className="row-between">
              <span className="t-body-m">
                {formatMoney(d.money.spentMinor, d.money.currency, { currency: false })} of {m(d.money.spendableMinor)} spent
              </span>
              {d.money.savingRatePercent > 0 && <span className="t-figure c-nile">Saving {d.money.savingRatePercent}%</span>}
            </div>
            {d.money.topCategories.length === 0 ? (
              <Empty>Nothing spent yet this month.</Empty>
            ) : (
              d.money.topCategories.map((c) => <CategoryRow key={c.categoryId ?? "none"} name={c.name} amount={`${m(c.spentMinor)} · ${c.sharePercent}%`} share={c.sharePercent} />)
            )}
          </Panel>
        </Section>

        <Section
          title="Waiting for you"
          action={d.newMessages.count ? { label: `${d.newMessages.count} new ${d.newMessages.count === 1 ? "message" : "messages"}`, href: "/messages" } : undefined}
        >
          <Panel padded>
            {d.reviewCount > 0 && <Banner title={`${d.reviewCount} bank ${d.reviewCount === 1 ? "message" : "messages"} to check`} action="Review" href="/review-inbox" />}
            {d.newMessages.latest.length > 0 && (
              <div className="panel--list stack">
                {d.newMessages.latest.map((msg) => (
                  <MessageRow
                    key={msg.id}
                    href={`/messages?id=${msg.id}`}
                    unread
                    name={msg.name}
                    time={messageTime(msg.createdAt, d.today, tz)}
                    subject={[msg.projectType, msg.budget].filter(Boolean).join(" · ") || "Contact form"}
                    preview={msg.body}
                  />
                ))}
              </div>
            )}
            {d.reviewCount === 0 && d.newMessages.count === 0 && <Empty>Nothing waiting. Bank messages to check and portfolio messages show up here.</Empty>}
          </Panel>
        </Section>

        <Section title="Today">
          <Panel padded>
            {d.agenda.length === 0 ? <Empty>Nothing scheduled today.</Empty> : d.agenda.map((item, i) => <TodayItem key={`${item.kind}-${item.id ?? i}`} tone={item.tone === "lapis" ? "lapis" : item.tone} title={item.title} detail={item.detail} />)}
          </Panel>
        </Section>
      </div>

      <div className="grid-3">
        <Section title="Tasks today" action={{ label: "All tasks", href: "/tasks" }}>
          <Panel list>
            <OverviewTasks tasks={d.tasksToday} />
          </Panel>
        </Section>

        <Section title="Learning" action={l.total ? { label: `${l.total} courses`, href: "/learning" } : undefined}>
          <Panel padded>
            {l.total === 0 ? (
              <Empty>Your courses appear here once they are added.</Empty>
            ) : (
              <>
                <div className="row-between">
                  <span className="t-body-m">
                    {l.done} of {l.total} courses done
                  </span>
                  <span className="t-figure c-lapis">{Math.round((l.minutesThisWeek / 60) * 10) / 10} h this week</span>
                </div>
                <ProgressBar share={(l.done / l.total) * 100} tone="lapis" label="Courses done" />
                {l.phases.map((p) => (
                  <div className="row-between" key={p.phase}>
                    <span className="t-body">
                      Phase {p.phase}: {p.name}
                    </span>
                    <span className="t-label muted">{p.started ? `${p.done} of ${p.total}` : "Not started"}</span>
                  </div>
                ))}
              </>
            )}
          </Panel>
        </Section>

        <Section title="Savings goals" action={{ label: "Manage", href: "/money/savings" }}>
          <Panel padded>
            {d.savingsGoals.length === 0 ? (
              <Empty>No savings goals yet.</Empty>
            ) : (
              d.savingsGoals.map((g) => (
                <div className="stack stack-8" key={g.id}>
                  <div className="row-between">
                    <span className="t-body-m">{g.name}</span>
                    <span className="t-figure muted">
                      {formatMoney(g.savedMinor, g.currency, { currency: false })} of {formatMoney(g.targetMinor, g.currency)}
                    </span>
                  </div>
                  <ProgressBar share={g.progressPercent} tone="brass" label={g.name} />
                  <span className="t-label muted">{describeGoal(g)}</span>
                </div>
              ))
            )}
          </Panel>
        </Section>
      </div>
    </TransactionEditorProvider>
  );
}
