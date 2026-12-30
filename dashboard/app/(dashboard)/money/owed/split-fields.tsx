"use client";

import { equalRows, formatMoney, parseAmountToMinor, type SplitRow } from "@life/domain";
import { Button, Field, Input } from "@/components/ui";
import { PeoplePicker } from "../people-picker";

/**
 * Splitting a bill: how many people (you included), each other person's name and share, and what is left as yours.
 * Changing the number of people splits it equally again; each share can then be changed by hand.
 */
export function SplitFields({
  rows,
  onRows,
  totalMinor,
  currency,
  known = [],
}: {
  rows: SplitRow[];
  onRows: (rows: SplitRow[]) => void;
  totalMinor: number | undefined;
  currency: string | undefined;
  known?: string[];
}) {
  const people = rows.length + 1;
  const others = rows.reduce((s, r) => s + (parseAmountToMinor(r.amount, currency) ?? 0), 0);
  const mine = totalMinor == null ? null : totalMinor - others;
  const set = (i: number, patch: Partial<SplitRow>) => onRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <div className="stack stack-12">
      <div className="row" style={{ alignItems: "flex-end" }}>
        <Field label="People, you included">
          {(id) => (
            <Input
              id={id}
              type="number"
              min={2}
              max={31}
              inputMode="numeric"
              value={people}
              onChange={(e) => onRows(equalRows(rows, Number(e.target.value), totalMinor))}
              style={{ width: 96 }}
            />
          )}
        </Field>
        <Button variant="ghost" disabled={!totalMinor} onClick={() => onRows(equalRows(rows, people, totalMinor))}>
          Split equally
        </Button>
      </div>
      {rows.map((r, i) => (
        <div key={i} className="row" style={{ alignItems: "flex-end" }}>
          <div style={{ flex: 2 }}>
            <Field label={`Person ${i + 2}`}>
              {(id) => <Input id={id} value={r.name} onChange={(e) => set(i, { name: e.target.value })} placeholder="Name" autoFocus={i === 0 && !r.name} />}
            </Field>
          </div>
          <div style={{ flex: 1 }}>
            <Field label={`Share${currency ? ` (${currency})` : ""}`}>
              {(id) => <Input id={id} inputMode="decimal" value={r.amount} onChange={(e) => set(i, { amount: e.target.value })} />}
            </Field>
          </div>
        </div>
      ))}
      <PeoplePicker
        names={known.filter((n) => !rows.some((r) => r.name.trim().toLowerCase() === n.toLowerCase()))}
        label="Tap someone you already have to fill the next empty name"
        onPick={(n) => {
          const i = rows.findIndex((r) => !r.name.trim());
          if (i >= 0) set(i, { name: n });
        }}
      />
      {mine != null && currency && (
        <div className="row-between panel panel--padded">
          <span className="t-body-m">Your share</span>
          <span className={mine < 0 ? "t-figure c-coral" : "t-figure"}>{mine < 0 ? "More than the bill" : formatMoney(mine, currency)}</span>
        </div>
      )}
      <p className="t-label muted">Only your share counts as spent. The others&apos; shares show in Owed to me until they pay you back.</p>
    </div>
  );
}
