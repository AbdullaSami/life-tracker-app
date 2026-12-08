"use client";

import { useState, useTransition } from "react";
import { formatMoney, formatShortMonth, parseAmountToMinor, type SavingsGoal } from "@life/domain";
import { Badge, Button, Drawer, Empty, Field, Input, Panel, ProgressBar } from "@/components/ui";
import { deleteSavingsGoalAction, saveSavingsGoalAction } from "../actions";

/** "Reached by Aug 2027 at 2,000 EGP a month" / "...; 3,000 a month gets you there by Jun 2027" */
export function goalLine(g: SavingsGoal): string {
  const per = formatMoney(g.monthlyMinor, g.currency);
  if (g.progressPercent >= 100) return "Reached";
  if (!g.expectedFinishOn) return g.targetDate ? `Set a monthly amount to reach it by ${formatShortMonth(g.targetDate)}` : "Set a monthly amount to see when you reach it";
  const base = `Reached by ${formatShortMonth(g.expectedFinishOn)} at ${per} a month`;
  return g.neededMonthlyMinor && g.targetDate
    ? `Reached by ${formatShortMonth(g.expectedFinishOn)}; ${formatMoney(g.neededMonthlyMinor, g.currency, { currency: false })} a month gets you there by ${formatShortMonth(g.targetDate)}`
    : base;
}

export function SavingsGoals({ goals }: { goals: SavingsGoal[] }) {
  const [editing, setEditing] = useState<{ open: boolean; goal?: SavingsGoal; key: number }>({ open: false, key: 0 });
  const open = (goal?: SavingsGoal) => setEditing((s) => ({ open: true, goal, key: s.key + 1 }));
  const active = goals.filter((g) => !g.archived);
  const archived = goals.filter((g) => g.archived);

  return (
    <>
      <div className="row-between">
        <p className="t-label muted">Monthly amounts are set aside before the daily allowance is worked out.</p>
        <Button variant="primary" icon="plus" onClick={() => open()}>
          New goal
        </Button>
      </div>
      <div className="grid-2">
        {active.length === 0 && (
          <Panel>
            <Empty>No savings goals yet. Add one: an emergency fund, a new laptop…</Empty>
          </Panel>
        )}
        {active.map((g) => (
          <button key={g.id} type="button" className="panel panel--padded" style={{ textAlign: "left" }} onClick={() => open(g)} aria-label={`Edit ${g.name}`}>
            <div className="row-between">
              <span className="t-body-m">{g.name}</span>
              <span className="t-figure muted">
                {formatMoney(g.savedMinor, g.currency, { currency: false })} of {formatMoney(g.targetMinor, g.currency)}
              </span>
            </div>
            <ProgressBar share={g.progressPercent} tone="brass" label={g.name} />
            <span className="t-label muted">{goalLine(g)}</span>
          </button>
        ))}
      </div>
      {archived.length > 0 && (
        <div className="chips">
          {archived.map((g) => (
            <button key={g.id} type="button" className="chip" onClick={() => open(g)}>
              {g.name} <Badge>Archived</Badge>
            </button>
          ))}
        </div>
      )}
      <Drawer open={editing.open} onClose={() => setEditing((s) => ({ ...s, open: false }))} title={editing.goal ? "Edit goal" : "New savings goal"}>
        {editing.open && <GoalForm key={editing.key} goal={editing.goal} onDone={() => setEditing((s) => ({ ...s, open: false }))} />}
      </Drawer>
    </>
  );
}

function GoalForm({ goal, onDone }: { goal?: SavingsGoal; onDone: () => void }) {
  const plain = (m?: number) => (m ? String(m / 100) : "");
  const [name, setName] = useState(goal?.name ?? "");
  const [target, setTarget] = useState(plain(goal?.targetMinor));
  const [saved, setSaved] = useState(plain(goal?.savedMinor));
  const [monthly, setMonthly] = useState(plain(goal?.monthlyMinor));
  const [targetDate, setTargetDate] = useState(goal?.targetDate ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit() {
    const targetMinor = parseAmountToMinor(target);
    const savedMinor = saved ? parseAmountToMinor(saved) : 0;
    const monthlyMinor = monthly ? parseAmountToMinor(monthly) : 0;
    if (!targetMinor) return setError("Enter the target amount");
    if (savedMinor === null || monthlyMinor === null) return setError("Amounts must be numbers");
    start(async () => {
      const r = await saveSavingsGoalAction(goal?.id ?? null, { name, targetMinor, savedMinor, monthlyMinor, targetDate: targetDate || null, archived: goal ? false : undefined });
      if (r.ok) onDone();
      else setError(r.error);
    });
  }

  return (
    <form
      className="stack stack-16"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Field label="Name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} required autoFocus placeholder="Emergency fund" />}</Field>
      <div className="field-row">
        <Field label="Target (EGP)">{(id) => <Input id={id} inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} required />}</Field>
        <Field label="Saved so far (EGP)">{(id) => <Input id={id} inputMode="decimal" value={saved} onChange={(e) => setSaved(e.target.value)} />}</Field>
      </div>
      <div className="field-row">
        <Field label="Each month (EGP)">{(id) => <Input id={id} inputMode="decimal" value={monthly} onChange={(e) => setMonthly(e.target.value)} />}</Field>
        <Field label="Target date (optional)">{(id) => <Input id={id} type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />}</Field>
      </div>
      {error && <p className="form-error">{error}</p>}
      <div className="row-between">
        {goal ? (
          <div className="row">
            <Button
              variant="danger"
              disabled={pending}
              onClick={() =>
                confirm(`Delete ${goal.name}?`) &&
                start(async () => {
                  const r = await deleteSavingsGoalAction(goal.id);
                  if (r.ok) onDone();
                  else setError(r.error);
                })
              }
            >
              Delete
            </Button>
            {!goal.archived && (
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const r = await saveSavingsGoalAction(goal.id, { archived: true });
                    if (r.ok) onDone();
                    else setError(r.error);
                  })
                }
              >
                Archive
              </Button>
            )}
          </div>
        ) : (
          <span />
        )}
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
