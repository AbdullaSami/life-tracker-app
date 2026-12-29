"use client";

import { expenseLabel, formatDayTime, formatMoney, paidBackText, type Category, type Transaction } from "@life/domain";
import { Amount, Badge, Empty, LogoChip, type Tone } from "@/components/ui";
import type { AccountOption } from "@/lib/money/accounts";
import { useTransactionEditor } from "./transaction-editor";

const sourceBadge: Record<Transaction["source"], { label: string; tone: Tone }> = {
  sms: { label: "SMS", tone: "nile" },
  manual: { label: "By hand", tone: "neutral" },
  shortcut: { label: "Shortcut", tone: "lapis" },
  import: { label: "Import", tone: "neutral" },
};

export function TransactionTable({
  items,
  accounts,
  categories,
  timezone,
}: {
  items: Transaction[];
  accounts: AccountOption[];
  categories: Category[];
  timezone: string;
}) {
  const { open } = useTransactionEditor();
  const account = new Map(accounts.map((a) => [a.id, a]));
  const category = new Map(categories.map((c) => [c.id, c]));

  if (items.length === 0) {
    return (
      <div className="table-wrap">
        <Empty>No transactions match. Add one, or change the filters.</Empty>
      </div>
    );
  }

  return (
    <div className="table-wrap">
      <table className="table table--tx">
        <colgroup>
          <col />
          <col className="col-category" />
          <col className="col-date" />
          <col className="col-source" />
          <col className="col-amount" />
        </colgroup>
        <thead>
          <tr>
            <th>Merchant</th>
            <th>Category</th>
            <th>Date</th>
            <th>Source</th>
            <th className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {items.map((tx) => {
            const from = account.get(tx.accountId);
            const to = tx.transferAccountId ? account.get(tx.transferAccountId) : undefined;
            const cat = tx.categoryId ? category.get(tx.categoryId) : undefined;
            const title = tx.merchant ?? (tx.direction === "transfer" ? `Transfer to ${to?.name ?? "account"}` : (tx.note ?? cat?.name ?? (tx.direction === "in" ? "Income" : "Expense")));
            const src = sourceBadge[tx.source];
            const paidBack = tx.direction === "out" ? paidBackText(tx) : null;
            return (
              <tr
                key={tx.id}
                className="is-clickable"
                tabIndex={0}
                aria-label={`Edit ${title}`}
                onClick={() => open(tx)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    open(tx);
                  }
                }}
              >
                <td>
                  <div className="cell-main">
                    <LogoChip label={from?.chip ?? "?"} tone={tx.direction === "in" ? "nile" : from?.kind === "cash" ? "neutral" : "lapis"} />
                    <div className="stack stack-2">
                      <span title={title}>{title}</span>
                      <span className="t-label muted">{to ? `${from?.label} → ${to.label}` : from?.label}</span>
                      {tx.settles && <span className="t-label muted">{`Pays back: ${expenseLabel(tx.settles, timezone)}`}</span>}
                      {paidBack && <span className="t-label c-nile">{paidBack}</span>}
                    </div>
                  </div>
                </td>
                <td>
                  {tx.isAdjustment ? (
                    <Badge tone="lapis" srSuffix="(not counted as income or spending)">Adjustment</Badge>
                  ) : tx.debtId ? (
                    <Badge tone="lapis" srSuffix={tx.linkAmountMinor ? "(only the rest counts as spending)" : "(not counted as income or spending)"}>
                      {tx.direction === "in" ? "Borrowed" : tx.linkAmountMinor ? `Paid back ${formatMoney(tx.linkAmountMinor, tx.currency, { currency: false })}` : "Paid back"}
                    </Badge>
                  ) : tx.direction === "transfer" ? <Badge tone="brass">Transfer</Badge> : cat ? <Badge tone={cat.kind === "income" ? "nile" : "neutral"}>{cat.name}</Badge> : <span className="t-label muted">—</span>}
                </td>
                <td>{formatDayTime(tx.occurredAt, timezone)}</td>
                <td>
                  <Badge tone={src.tone}>{src.label}</Badge>
                </td>
                <td className="num">
                  <Amount minor={tx.amountMinor} currency={tx.currency} direction={tx.direction} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
