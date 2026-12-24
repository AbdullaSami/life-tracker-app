"use client";

import { useState, useTransition } from "react";
import { changeTitle, DUPLICATE_WINDOW_HOURS, snapshotLine, type Category, type DuplicatePair, type Project, type TransactionChange } from "@life/domain";
import { Button, Empty, Panel, Section } from "@/components/ui";
import type { AccountOption } from "@/lib/money/accounts";
import { dismissDuplicateAction, undoChangeAction } from "./actions";
import { at, lookupsFor } from "./history";
import { useTransactionEditor } from "./transaction-editor";

type Lookups = { accounts: AccountOption[]; categories: Category[]; projects?: Project[]; timezone: string };

/** Money page: saved pairs that look like the same money. Open either one to fix it, or say they're fine. */
export function PossibleDuplicates({ pairs, ...l }: Lookups & { pairs: DuplicatePair[] }) {
  const lookups = lookupsFor(l);
  const { open: onOpen } = useTransactionEditor();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const shown = pairs.filter((p) => !hidden.has(`${p.a.id}|${p.b.id}`));
  if (!shown.length) return null;

  function fine(p: DuplicatePair) {
    start(async () => {
      const res = await dismissDuplicateAction(p.a.id, p.b.id);
      if (res.ok) setHidden((h) => new Set(h).add(`${p.a.id}|${p.b.id}`));
      else setError(res.error);
    });
  }

  return (
    <Section title="Possible duplicates">
      <Panel padded>
        <div className="stack stack-16">
          <p className="t-label muted">Same amount on the same account, within {DUPLICATE_WINDOW_HOURS} hours. Open one to fix or delete it.</p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {shown.map((p) => (
            <div key={`${p.a.id}|${p.b.id}`} className="stack stack-4">
              {[p.a, p.b].map((t) => (
                <button key={t.id} type="button" className="banner__action" onClick={() => onOpen(t)} style={{ textAlign: "start", whiteSpace: "normal", color: "inherit", font: "var(--text-label)" }}>
                  {snapshotLine(t, lookups)}
                  {t.source === "sms" ? " · bank message" : ""}
                </button>
              ))}
              <div>
                <Button size="sm" variant="ghost" onClick={() => fine(p)} disabled={pending}>
                  Not a duplicate
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </Section>
  );
}

/** Money page: transactions deleted in the last 30 days, with Restore. */
export function RecentlyDeleted({ items, ...l }: Lookups & { items: TransactionChange[] }) {
  const lookups = lookupsFor(l);
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const shown = items.filter((c) => !gone.has(c.id));
  if (!items.length) return null;

  function restore(c: TransactionChange) {
    start(async () => {
      const res = await undoChangeAction(c.id);
      if (res.ok) setGone((g) => new Set(g).add(c.id));
      else setError(res.error);
    });
  }

  return (
    <Section title="Recently deleted">
      <Panel padded>
        <div className="stack stack-12">
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {shown.length === 0 ? (
            <Empty>Nothing deleted in the last 30 days.</Empty>
          ) : (
            shown.map((c) => (
              <div key={c.id} className="row-between" style={{ gap: 8, alignItems: "flex-start" }}>
                <span className="stack stack-2">
                  <span className="t-label">{c.before ? snapshotLine(c.before, lookups) : "Transaction"}</span>
                  <span className="t-caption muted">
                    {changeTitle(c)}, {at(c.changedAt, lookups.timezone ?? "Africa/Cairo")}
                  </span>
                </span>
                <Button size="sm" variant="ghost" onClick={() => restore(c)} disabled={pending}>
                  Restore
                </Button>
              </div>
            ))
          )}
        </div>
      </Panel>
    </Section>
  );
}
