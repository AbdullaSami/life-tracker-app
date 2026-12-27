import { Suspense } from "react";
import { io } from "next/cache";
import Link from "next/link";
import { addMonths, formatMoney, formatMonth, monthEnd, parseMonth, schemas } from "@life/domain";
import { Empty, Icon, PageHeader, Panel, Section, StatTile } from "@/components/ui";
import { listCollections } from "@/lib/collections";
import { listProjects } from "@/lib/tasks";
import { accountOptions, listCategories, listDebts, listDeletedTransactions, listOwed, listPossibleDuplicates, listSettleableExpenses, listTransactions, moneyContext, moneySummary } from "@/lib/money";
import { MonthSelect, ShowMore, TransactionToolbar } from "./toolbar";
import { CategorySpendList } from "./category-spend";
import { TransactionTable } from "./transaction-table";
import { AddTransactionButton, TransactionEditorProvider } from "./transaction-editor";
import { StatementButton } from "./statement-button";
import { PossibleDuplicates, RecentlyDeleted } from "./money-checks";
import { CashCheck } from "./cash-check";

export const metadata = { title: "Money" };

type Search = Record<string, string | string[] | undefined>;

export default function MoneyPage({ searchParams }: PageProps<"/money">) {
  return (
    <Suspense fallback={<MoneySkeleton />}>
      <Money searchParams={searchParams} />
    </Suspense>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

async function Money({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  await io(); // "today" depends on the current time
  const ctx = await moneyContext();
  const month = parseMonth(one(sp.month)) ?? ctx.month;
  const monthKey = month.slice(0, 7);
  const limit = Math.min(500, Number(one(sp.limit)) || 50);
  const filters = schemas.transactionQuery.parse({
    month: monthKey,
    q: one(sp.q),
    accountId: one(sp.accountId),
    categoryId: one(sp.categoryId),
    source: one(sp.source),
    limit,
  });

  const [summary, page, accounts, categories, projects, payments, settleable, duplicates, deleted, owed, debts] = await Promise.all([
    moneySummary(month),
    listTransactions(filters),
    accountOptions(),
    listCategories(),
    listProjects(),
    listCollections({ openOnly: true }),
    listSettleableExpenses(),
    listPossibleDuplicates(),
    listDeletedTransactions(),
    listOwed(),
    listDebts(),
  ]);
  const lookups = { accounts, categories, projects, timezone: ctx.timezone };

  const months = Array.from({ length: 13 }, (_, i) => addMonths(ctx.month, -i)).map((m) => ({ value: m.slice(0, 7), label: formatMonth(m) }));
  const exportQuery = new URLSearchParams(Object.entries({ ...filters, limit: undefined }).filter(([, v]) => v) as [string, string][]);
  const m = (minor: number) => formatMoney(minor, summary.currency);
  const f = (minor: number) => formatMoney(minor, summary.currency, { currency: false });
  const spendRows = summary.byCategory.map((c) => ({
    key: c.categoryId ?? "none",
    name: c.name,
    amount: c.budgetMinor ? `${f(c.spentMinor)} of ${f(c.budgetMinor)}` : `${f(c.spentMinor)} · ${c.sharePercent}%`,
    share: c.budgetMinor ? (c.budgetPercent ?? 0) : c.sharePercent,
    budget: !!c.budgetMinor,
  }));

  return (
    <TransactionEditorProvider accounts={accounts} categories={categories} timezone={ctx.timezone} projects={projects} payments={payments} settleable={settleable}>
      <PageHeader
        kicker={formatMonth(month)}
        title="Money"
        actions={
          <>
            <MonthSelect months={months} value={monthKey} />
            <a className="btn" href={`/api/v1/transactions/export?${exportQuery}`} download>
              <Icon name="download" size="sm" />
              Export CSV
            </a>
            <StatementButton accounts={accounts} accountId={filters.accountId} from={month} to={monthKey === ctx.month.slice(0, 7) ? ctx.today : monthEnd(month)} />
            <AddTransactionButton />
          </>
        }
      />

      <div className="stats" style={{ gridTemplateColumns: "repeat(4, 1fr)" }}>
        <StatTile
          label="Income"
          value={<span className="c-nile">{m(summary.incomeMinor)}</span>}
          unit={summary.foreignIncome.length ? summary.foreignIncome.map((f) => `+${formatMoney(f.amountMinor, f.currency)}`).join(", ") + " included" : undefined}
        />
        <StatTile label="Spent" value={m(summary.spentMinor)} unit={`of ${formatMoney(summary.spendableMinor, summary.currency, { currency: false })} spendable`} />
        <StatTile label="Saved" value={<span className="c-brass">{m(summary.savedMinor)}</span>} unit={`Savings rate ${summary.savingRatePercent}%`} />
        <StatTile
          label="Fixed bills"
          value={m(summary.fixedBillsMinor)}
          unit={summary.fixedBillsCount ? `${summary.fixedBillsCount} subscriptions and bills` : "None added yet"}
        />
      </div>

      <div className="grid-main-side grid-main-side--money">
        <section className="section" aria-labelledby="tx">
          <div className="section-header">
            <h2 className="section-header__title" id="tx">
              Transactions
            </h2>
          </div>
          <TransactionToolbar accounts={accounts} categories={categories} />
          <TransactionTable items={page.items} accounts={accounts} categories={categories} timezone={ctx.timezone} />
          {page.nextCursor && <ShowMore limit={limit} />}
        </section>

        <div className="stack stack-24 money-side">
          <CashCheck accounts={accounts} categories={categories} timezone={ctx.timezone} />
          <PossibleDuplicates pairs={duplicates} {...lookups} />
          <Section title="Where it went" action={{ label: "Edit budgets", href: "/money/budgets" }}>
            <Panel padded>
              <CategorySpendList rows={spendRows} />
            </Panel>
          </Section>

          <Section title="Top merchants">
            <Panel padded>
              {summary.topMerchants.length === 0 ? (
                <Empty>Nothing spent this month yet.</Empty>
              ) : (
                summary.topMerchants.map((t) => (
                  <div className="row-between" key={t.merchant}>
                    <span>{t.merchant}</span>
                    <span className="t-figure muted">{m(t.spentMinor)}</span>
                  </div>
                ))
              )}
            </Panel>
          </Section>

          <Section title="Owed to me" action={{ label: "All", href: "/money/owed" }}>
            <Panel padded>
              <Link className="row-between" href="/money/owed">
                <span>
                  {owed.open.length
                    ? `${owed.open.length} ${owed.open.length === 1 ? "expense" : "expenses"} not paid back yet`
                    : owed.unmarked.length
                      ? `Money came back for ${owed.unmarked.length} ${owed.unmarked.length === 1 ? "expense" : "expenses"}: say how much is owed`
                      : "Expenses you paid for someone else"}
                </span>
                <span className="t-figure c-coral">{owed.totalRemainingMinor ? formatMoney(owed.totalRemainingMinor, owed.currency) : <Icon name="chevron-right" size="sm" className="muted" />}</span>
              </Link>
            </Panel>
          </Section>

          <Section title="I owe" action={{ label: "All", href: "/money/i-owe" }}>
            <Panel padded>
              <Link className="row-between" href="/money/i-owe">
                <span>
                  {debts.open.length
                    ? `${debts.open.length} ${debts.open.length === 1 ? "loan" : "loans"} to pay back${debts.people.length ? ` · ${debts.people.map((p) => p.lender).slice(0, 3).join(", ")}` : ""}`
                    : "Money you borrowed from someone"}
                </span>
                <span className="t-figure c-coral">{debts.totalRemainingMinor ? formatMoney(debts.totalRemainingMinor, debts.currency) : <Icon name="chevron-right" size="sm" className="muted" />}</span>
              </Link>
            </Panel>
          </Section>

          <Section title="Savings goals" action={{ label: "Manage", href: "/money/savings" }}>
            <Panel padded>
              <Link className="row-between" href="/money/savings">
                <span>Targets, monthly amounts and finish dates</span>
                <Icon name="chevron-right" size="sm" className="muted" />
              </Link>
            </Panel>
          </Section>

          <RecentlyDeleted items={deleted} {...lookups} />
        </div>
      </div>
    </TransactionEditorProvider>
  );
}

function MoneySkeleton() {
  return (
    <>
      <PageHeader title="Money" />
      <div className="stats" style={{ gridTemplateColumns: "repeat(4, 1fr)" }} aria-busy="true">
        {["Income", "Spent", "Saved", "Fixed bills"].map((l) => (
          <StatTile key={l} label={l} value="—" />
        ))}
      </div>
    </>
  );
}
