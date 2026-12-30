"use client";

import { useEffect, useState } from "react";
import { expenseLabel, formatMoney, type Transaction } from "@life/domain";
import { Field, Input, Select } from "@/components/ui";
import type { AccountOption } from "@/lib/money/accounts";

type Loaded = { ok: true; data: Transaction[] } | { ok: false; error: string };

/** Money already recorded that a repayment or a pay-back can be linked to, loaded once. */
export function useRecordedMoney(load: () => Promise<Loaded>, enabled: boolean) {
  const [state, setState] = useState<{ list: Transaction[] | null; error: string | null }>({ list: null, error: null });
  useEffect(() => {
    if (!enabled || state.list) return;
    let live = true;
    load().then((r) => live && setState(r.ok ? { list: r.data, error: null } : { list: [], error: r.error }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);
  return state;
}

/** "InstaPay Omar · 1,500 EGP · 3 Sep · from Bank (InstaPay)" */
export function recordedLabel(tx: Transaction, accounts: AccountOption[], timezone: string): string {
  const account = accounts.find((a) => a.id === tx.accountId)?.label;
  const free = tx.linkFreeMinor != null && tx.linkFreeMinor < tx.amountMinor ? `${formatMoney(tx.linkFreeMinor, tx.currency)} still free` : null;
  return [expenseLabel(tx, timezone), account ? `${tx.direction === "in" ? "into" : "from"} ${account}` : null, tx.instapay ? "InstaPay" : null, free].filter(Boolean).join(" · ");
}

/**
 * Pick money already recorded and how much of it counts. The amount starts at all of it, or at what is still
 * owed when that is less.
 */
export function RecordedMoneyFields({
  list,
  error,
  accounts,
  timezone,
  transactionId,
  onPick,
  amount,
  onAmount,
  leftMinor,
  currency,
  kind,
}: {
  list: Transaction[] | null;
  error: string | null;
  accounts: AccountOption[];
  timezone: string;
  transactionId: string;
  onPick: (tx: Transaction | null) => void;
  amount: string;
  onAmount: (v: string) => void;
  leftMinor: number;
  currency: string;
  kind: "out" | "in";
}) {
  const picked = list?.find((x) => x.id === transactionId) ?? null;
  if (!list) return <p className="t-label muted">Loading money already recorded…</p>;
  if (error) return <p className="form-error">{error}</p>;
  if (!list.length)
    return <p className="t-label muted">{kind === "out" ? `No money out in ${currency} is free to link.` : "No money in is free to link."} Record it by hand instead.</p>;
  return (
    <>
      <Field label={kind === "out" ? "Money that went out" : "Money that came in"} hint="Already recorded, from a bank message or by hand. No new money is added.">
        {(id) => (
          <Select id={id} value={transactionId} onChange={(e) => onPick(list.find((x) => x.id === e.target.value) ?? null)} required>
            <option value="">Pick one…</option>
            {list.map((x) => (
              <option key={x.id} value={x.id}>
                {recordedLabel(x, accounts, timezone)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {picked && (
        <Field
          label={`How much of it (${picked.currency})`}
          hint={`All of it is ${formatMoney(picked.amountMinor, picked.currency)}${freeMinor(picked) < picked.amountMinor ? `, ${formatMoney(freeMinor(picked), picked.currency)} of it is still free (the rest pays back other things)` : ""}${leftMinor ? `, and ${formatMoney(leftMinor, currency)} is still left` : ""}. ${kind === "out" ? "The rest stays spending." : "The rest stays as it is."}`}
        >
          {(id) => <Input id={id} inputMode="decimal" value={amount} onChange={(e) => onAmount(e.target.value)} />}
        </Field>
      )}
    </>
  );
}

/** What a picked transaction should count for by default: all of it, or what is still left when that is less. */
export const defaultPart = (tx: Transaction, leftMinor: number, sameCurrency: boolean) =>
  String((sameCurrency && leftMinor > 0 ? Math.min(leftMinor, freeMinor(tx)) : freeMinor(tx)) / 100);

/** How much of a transaction can still be linked: what other expenses don't already take. */
export const freeMinor = (tx: Transaction) => tx.linkFreeMinor ?? tx.amountMinor;
