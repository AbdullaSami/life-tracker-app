"use client";

import { useState, useTransition } from "react";
import {
  adjustmentLabel,
  changeTitle,
  formatMoney,
  parseAmountToMinor,
  reconcileCauseText,
  reconcileHeadline,
  reconcileNoCauseText,
  snapshotLine,
  type Category,
  type ReconcileCheck,
} from "@life/domain";
import { Button, Field, Input, Panel, Section, Select } from "@/components/ui";
import type { AccountOption } from "@/lib/money/accounts";
import { checkReconcileAction, reconcileAction, undoChangeAction } from "./actions";
import { at, lookupsFor } from "./history";
import { useTransactionEditor } from "./transaction-editor";

/**
 * Money page: count the cash you have, see how far the app's balance is from it, the likely causes, and fix
 * one or record a balance adjustment (not counted as income or spending).
 */
export function CashCheck({ accounts, categories, timezone }: { accounts: AccountOption[]; categories: Category[]; timezone: string }) {
  const cash = accounts.filter((a) => a.kind === "cash" && !a.archived);
  const lookups = lookupsFor({ accounts, categories, timezone });
  const { open } = useTransactionEditor();
  const [accountId, setAccountId] = useState(cash[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [result, setResult] = useState<ReconcileCheck | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!cash.length) return null;
  const account = cash.find((a) => a.id === accountId) ?? cash[0]!;
  const m = (minor: number) => formatMoney(minor, account.currency);

  function check(counted = parseAmountToMinor(amount, account.currency)) {
    setError(null);
    setDone(null);
    if (counted === null) return setError("Type the cash you have, like 1,019");
    start(async () => {
      const res = await checkReconcileAction(account.id, counted);
      if (res.ok) setResult(res.data);
      else setError(res.error);
    });
  }

  function undo(changeId: string) {
    start(async () => {
      const res = await undoChangeAction(changeId);
      if (!res.ok) return setError(res.error);
      if (result) check(result.countedMinor);
    });
  }

  function adjust() {
    if (!result) return;
    start(async () => {
      const res = await reconcileAction(account.id, result.countedMinor, note.trim() || null);
      if (!res.ok) return setError(res.error);
      setDone(`${account.name} is now ${m(res.data.balanceMinor)}. The adjustment is in your transactions, and isn't counted as income or spending.`);
      setResult(null);
      setAmount("");
      setNote("");
    });
  }

  return (
    <Section title="Cash check">
      <Panel padded>
        <form
          className="stack stack-12"
          onSubmit={(e) => {
            e.preventDefault();
            check();
          }}
        >
          <p className="t-label muted">Count the cash you have and type it here. The app compares it with the balance and looks for what explains any difference.</p>
          <div className="field-row">
            {cash.length > 1 && (
              <Field label="Account">
                {(id) => (
                  <Select
                    id={id}
                    value={account.id}
                    onChange={(e) => {
                      setAccountId(e.target.value);
                      setResult(null);
                    }}
                  >
                    {cash.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            )}
            <Field label={`Cash you have (${account.currency})`}>
              {(id) => <Input id={id} inputMode="decimal" autoComplete="off" placeholder="1,019" value={amount} onChange={(e) => setAmount(e.target.value)} />}
            </Field>
          </div>
          <div>
            <Button type="submit" size="sm" disabled={pending || !amount.trim()}>
              Check
            </Button>
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {done && (
            <p className="t-label c-nile" role="status">
              {done}
            </p>
          )}
        </form>

        {result && (
          <div className="stack stack-12" style={{ marginTop: 16 }} aria-live="polite">
            <div className="stack stack-2">
              <p className="t-body-m">{reconcileHeadline(result.differenceMinor, result.currency)}</p>
              <p className="t-label muted">
                The app shows {m(result.balanceMinor)}. You counted {m(result.countedMinor)}.
              </p>
            </div>

            {result.differenceMinor !== 0 && (
              <>
                {result.causes.length === 0 ? (
                  <p className="t-label">{reconcileNoCauseText(result.differenceMinor)}</p>
                ) : (
                  <div className="stack stack-12">
                    <p className="t-label muted">What may explain it, from the last {result.days} days:</p>
                    {result.causes.map((c) => (
                      <div key={`${c.kind}:${c.change?.id ?? c.transaction.id}`} className="stack stack-4">
                        <p className="t-label">{reconcileCauseText(c, result.differenceMinor, result.currency)}</p>
                        {c.change ? (
                          <span className="t-label muted">
                            {changeTitle(c.change)}, {at(c.change.changedAt, timezone)}: {snapshotLine(c.change.after ?? c.change.before!, lookups)}
                          </span>
                        ) : null}
                        {(c.change && !c.change.after ? [] : [c.transaction, ...(c.other ? [c.other] : [])]).map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            className="banner__action"
                            onClick={() => open(t)}
                            style={{ textAlign: "start", whiteSpace: "normal", color: "inherit", font: "var(--text-label)" }}
                          >
                            {snapshotLine(t, lookups)}
                            {t.source === "sms" ? " · bank message" : ""}
                          </button>
                        ))}
                        {c.change?.canUndo && (
                          <div>
                            <Button size="sm" variant="ghost" onClick={() => undo(c.change!.id)} disabled={pending}>
                              Undo this change
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                    <p className="t-caption muted">Open one to fix or delete it, then check again.</p>
                  </div>
                )}

                <div className="stack stack-8" style={{ borderTop: "1px solid var(--color-line)", paddingTop: 12 }}>
                  <p className="t-label muted">
                    Or record an adjustment, so the balance becomes {m(result.countedMinor)}. It changes the balance only, and isn&apos;t counted as income, spending or saved.
                  </p>
                  <Field label="Note (optional)">
                    {(id) => <Input id={id} maxLength={300} placeholder="Lost, or spent without recording" value={note} onChange={(e) => setNote(e.target.value)} />}
                  </Field>
                  <div className="row" style={{ flexWrap: "wrap" }}>
                    <Button size="sm" variant="primary" onClick={adjust} disabled={pending}>
                      {adjustmentLabel(result.differenceMinor, result.currency)}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => check(result.countedMinor)} disabled={pending}>
                      Check again
                    </Button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </Panel>
    </Section>
  );
}
