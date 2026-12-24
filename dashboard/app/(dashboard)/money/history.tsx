"use client";

import { useEffect, useState, useTransition } from "react";
import {
  changeLines,
  changeTitle,
  DUPLICATE_WINDOW_HOURS,
  formatDayMonth,
  formatTime,
  snapshotLine,
  todayIn,
  type Category,
  type HistoryLookups,
  type Project,
  type Transaction,
  type TransactionChange,
} from "@life/domain";
import { Button } from "@/components/ui";
import type { AccountOption } from "@/lib/money/accounts";
import { transactionHistoryAction, undoChangeAction } from "./actions";

/** Names for accounts, categories and projects in history lines. */
export function lookupsFor({
  accounts,
  categories = [],
  projects = [],
  timezone,
}: {
  accounts: AccountOption[];
  categories?: Category[];
  projects?: Project[];
  timezone: string;
}): HistoryLookups {
  return {
    account: (id) => accounts.find((a) => a.id === id)?.label,
    category: (id) => categories.find((c) => c.id === id)?.name,
    project: (id) => projects.find((p) => p.id === id)?.name,
    timezone,
  };
}

export const at = (iso: string, tz: string) => `${formatDayMonth(todayIn(tz, new Date(iso)))}, ${formatTime(iso, tz)}`;

/** Shown in the editor before saving: these look like the same money. Save anyway, or open one to fix it. */
export function DuplicateWarning({
  items,
  lookups,
  onOpen,
  onSaveAnyway,
  onCancel,
  pending,
}: {
  items: Transaction[];
  lookups: HistoryLookups;
  /** Open one to look at it or fix it (the Money page); without it the list is plain text. */
  onOpen?: (tx: Transaction) => void;
  onSaveAnyway: () => void;
  onCancel: () => void;
  pending: boolean;
}) {
  return (
    <div className="banner banner--coral stack stack-8" role="alert" style={{ alignItems: "stretch" }}>
      <span className="banner__title">{items.length === 1 ? "This looks like money you already recorded" : `This looks like money you already recorded ${items.length} times`}</span>
      <span className="banner__sub">
        Same amount, same account and way, within {DUPLICATE_WINDOW_HOURS} hours. A bank message and an entry by hand for the same withdrawal count twice.
      </span>
      <ul className="stack stack-4" style={{ margin: 0, paddingInlineStart: 18 }}>
        {items.map((t) => (
          <li key={t.id}>
            {onOpen ? (
              <button type="button" className="banner__action" onClick={() => onOpen(t)} style={{ textAlign: "start", whiteSpace: "normal" }}>
                {snapshotLine(t, lookups)}
              </button>
            ) : (
              <span className="banner__title">{snapshotLine(t, lookups)}</span>
            )}
            {t.source === "sms" && <span className="banner__sub"> · from a bank message</span>}
          </li>
        ))}
      </ul>
      <div className="row" style={{ gap: 8, justifyContent: "flex-end" }}>
        <Button size="sm" variant="ghost" onClick={onCancel} disabled={pending}>
          Don&apos;t save
        </Button>
        <Button size="sm" variant="danger" onClick={onSaveAnyway} disabled={pending}>
          Save anyway
        </Button>
      </div>
    </div>
  );
}

/** A transaction's history in the editor, newest first, with Undo on the changes that can still be undone. */
export function TransactionHistory({ txId, lookups, onUndone }: { txId: string; lookups: HistoryLookups; onUndone: (tx: Transaction | null) => void }) {
  const [items, setItems] = useState<TransactionChange[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let live = true;
    transactionHistoryAction(txId).then((res) => {
      if (!live) return;
      if (res.ok) setItems(res.data);
      else setError(res.error);
    });
    return () => {
      live = false;
    };
  }, [txId]);

  function undo(c: TransactionChange) {
    const what = c.action === "create" ? "This deletes the transaction (you can restore it after)." : c.action === "delete" ? "This brings the transaction back." : "This puts back how it was before this change.";
    if (!confirm(`Undo "${changeTitle(c)}"? ${what}`)) return;
    start(async () => {
      const res = await undoChangeAction(c.id);
      if (res.ok) onUndone(res.data.transaction);
      else setError(res.error);
    });
  }

  return (
    <section className="stack stack-8" aria-labelledby={`history-${txId}`}>
      <h3 className="t-body-m" id={`history-${txId}`}>
        History
      </h3>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!items ? (
        <p className="t-label muted">Loading…</p>
      ) : items.length === 0 ? (
        <p className="t-label muted">No changes recorded since history was turned on.</p>
      ) : (
        <ol className="stack stack-12" style={{ margin: 0, padding: 0, listStyle: "none" }}>
          {items.map((c) => (
            <li key={c.id} className="stack stack-2">
              <div className="row-between" style={{ gap: 8 }}>
                <span className="t-body-m">
                  {changeTitle(c)}
                  {c.undoneAt && <span className="t-label muted"> · undone</span>}
                </span>
                {c.canUndo && (
                  <Button size="sm" variant="ghost" onClick={() => undo(c)} disabled={pending}>
                    {c.action === "delete" ? "Restore" : "Undo"}
                  </Button>
                )}
              </div>
              <span className="t-label muted">{at(c.changedAt, lookups.timezone ?? "Africa/Cairo")}</span>
              {changeLines(c, lookups).map((l) => (
                <span key={l} className="t-label">
                  {l}
                </span>
              ))}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
