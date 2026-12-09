import { Suspense } from "react";
import { io } from "next/cache";
import { formatMoney, subscriptionKinds, subscriptionStatuses, type SubscriptionKind, type SubscriptionStatus } from "@life/domain";
import { CalendarMonth, Legend, PageHeader, StatTile } from "@/components/ui";
import { accountOptions, listCategories } from "@/lib/money";
import { listSubscriptions, subscriptionCalendar, subscriptionsOverview } from "@/lib/subscriptions";
import { AddSubscriptionButton, SubscriptionBanners, SubscriptionEditorProvider, SubscriptionFilters, SubscriptionTable } from "./subscriptions-editor";

export const metadata = { title: "Subscriptions and bills" };

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

export default function SubscriptionsPage({ searchParams }: PageProps<"/subscriptions">) {
  return (
    <Suspense fallback={<Skeleton />}>
      <Subscriptions searchParams={searchParams} />
    </Suspense>
  );
}

async function Subscriptions({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  await io(); // due dates are worded against today
  const kindParam = one(sp.kind);
  const statusParam = one(sp.status);
  const kind = subscriptionKinds.includes(kindParam as SubscriptionKind) ? (kindParam as SubscriptionKind) : null;
  const status = subscriptionStatuses.includes(statusParam as SubscriptionStatus) ? (statusParam as SubscriptionStatus) : "active";

  const [all, overview, accounts, categories] = await Promise.all([listSubscriptions(), subscriptionsOverview(30), accountOptions(), listCategories()]);
  const today = overview.today;
  const calendar = await subscriptionCalendar(today);
  const rows = all.filter((s) => s.status === status && (!kind || s.kind === kind));
  const m = (minor: number) => formatMoney(minor, overview.currency, { decimals: "never" });
  const paid = overview.paidThisMonth;
  const monthName = new Date(`${today}T00:00:00Z`).toLocaleString("en-GB", { month: "long", timeZone: "UTC" });
  const titles = Object.fromEntries(Object.entries(calendar.names).map(([d, names]) => [d, names.join(", ")]));

  return (
    <SubscriptionEditorProvider subs={all} accounts={accounts} categories={categories} today={today}>
      <PageHeader kicker={`${overview.activeCount} active`} title="Subscriptions and bills" actions={<AddSubscriptionButton />} />

      <div className="stats" style={{ gridTemplateColumns: "repeat(4, 1fr)" }}>
        <StatTile label="Per month" value={m(overview.monthlyTotalMinor)} unit="yearly items spread over 12 months" />
        <StatTile label="Per year" value={m(overview.yearlyTotalMinor)} unit="at current prices" />
        <StatTile
          label="Next 30 days"
          value={<span className="c-brass">{m(overview.next30.totalMinor)}</span>}
          unit={overview.next30.count === 1 ? "1 payment" : `${overview.next30.count} payments`}
        />
        <StatTile
          label="Paid this month"
          value={<span className="c-nile">{m(paid.totalMinor)}</span>}
          unit={
            paid.count === 0
              ? "nothing yet"
              : paid.matchedCount === paid.count
                ? "matched from bank SMS"
                : `${paid.count} payments, ${paid.matchedCount} from bank SMS`
          }
        />
      </div>

      <SubscriptionBanners subs={all} today={today} />

      <div className="grid-main-side">
        <section className="section" aria-labelledby="all">
          <div className="section-header">
            <h2 className="section-header__title" id="all">
              All subscriptions and bills
            </h2>
          </div>
          <SubscriptionFilters kind={kind} status={status} />
          <SubscriptionTable items={rows} accounts={accounts} today={today} empty={all.length === 0 ? "none" : "filtered"} />
        </section>

        <section className="section" aria-labelledby="month">
          <div className="section-header">
            <h2 className="section-header__title" id="month">
              {monthName}
            </h2>
          </div>
          <div className="panel panel--padded">
            <CalendarMonth month={today} today={today} states={calendar.states} titles={titles} label={`${monthName}: due and paid days`} />
            <Legend
              items={[
                { label: "Due", color: "var(--color-brass-tint)" },
                { label: "Paid", color: "var(--color-nile-tint)" },
              ]}
            />
            <span className="t-label muted">Bill reminders are sent 3 days before each due date.</span>
          </div>
        </section>
      </div>
    </SubscriptionEditorProvider>
  );
}

function Skeleton() {
  return (
    <>
      <PageHeader title="Subscriptions and bills" />
      <div className="stats" style={{ gridTemplateColumns: "repeat(4, 1fr)" }} aria-busy="true">
        {["Per month", "Per year", "Next 30 days", "Paid this month"].map((l) => (
          <StatTile key={l} label={l} value="—" />
        ))}
      </div>
    </>
  );
}
