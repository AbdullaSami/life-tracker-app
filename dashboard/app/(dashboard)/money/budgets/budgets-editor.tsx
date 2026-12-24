"use client";

import { useState, useTransition } from "react";
import { formatMoney, parseAmountToMinor, percent, type Category } from "@life/domain";
import { Badge, Button, Drawer, Empty, Field, Input, ProgressBar, Section, Select, Switch } from "@/components/ui";
import { deleteCategoryAction, saveCategoryAction, setBudgetAction, setExpectedIncomeAction } from "../actions";

interface Plan {
  expectedIncomeMinor: number;
  actualIncomeMinor: number;
  fixedBillsMinor: number;
  savingsMinor: number;
  totalBudgetMinor: number | null;
  spendableMinor: number;
}

const COLORS = ["#0E6B5C", "#A8691A", "#B93C2A", "#2F5DA8", "#5E6B67", "#7A4FA0", "#2C8A9E", "#B0567D"];

const egp = (minor: number) => formatMoney(minor, "EGP");
const plain = (minor: number | null | undefined) => (minor ? String(minor / 100) : "");

/** Money input that saves when you leave the field (or press Enter). */
function AmountCell({ label, initial, onSave }: { label: string; initial: number | null; onSave: (minor: number) => Promise<string | null> }) {
  const [value, setValue] = useState(plain(initial));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  function commit() {
    if (value === plain(initial)) return;
    const minor = value.trim() === "" ? 0 : parseAmountToMinor(value);
    if (minor === null) return setError("Not a number");
    setError(null);
    start(async () => setError(await onSave(minor)));
  }
  return (
    <div className="stack stack-2">
      <Input
        aria-label={label}
        inputMode="decimal"
        placeholder="No budget"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        aria-invalid={!!error}
        style={{ width: 140, textAlign: "right", opacity: pending ? 0.6 : 1 }}
      />
      {error && <span className="form-error">{error}</span>}
    </div>
  );
}

export function BudgetsEditor({
  month,
  monthLabel,
  plan,
  categories,
  budgets,
  spent,
}: {
  month: string;
  monthLabel: string;
  plan: Plan;
  categories: Category[];
  budgets: Record<string, number>;
  spent: Record<string, number>;
}) {
  const [editing, setEditing] = useState<{ open: boolean; cat?: Category; key: number }>({ open: false, key: 0 });
  const [showArchived, setShowArchived] = useState(false);
  const expense = categories.filter((c) => c.kind === "expense" && (showArchived || !c.archived));
  const income = categories.filter((c) => c.kind === "income" && (showArchived || !c.archived));
  const save = (categoryId: string | null) => async (minor: number) => {
    const r = await setBudgetAction(month, categoryId, minor);
    return r.ok ? null : r.error;
  };
  const openEditor = (cat?: Category) => setEditing((s) => ({ open: true, cat, key: s.key + 1 }));

  return (
    <>
      <div className="grid-main-side">
        <Section title={`Budgets from ${monthLabel}`}>
          <p className="t-label muted">A budget carries into the following months until you change it. Leave it empty for no budget.</p>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Spent this month</th>
                  <th className="num">Monthly budget (EGP)</th>
                </tr>
              </thead>
              <tbody>
                {expense.map((c) => {
                  const budget = budgets[c.id] ?? null;
                  const s = spent[c.id] ?? 0;
                  return (
                    <tr key={c.id}>
                      <td>
                        <button type="button" className="cell-main" onClick={() => openEditor(c)} aria-label={`Edit ${c.name}`} style={{ textAlign: "left" }}>
                          <span className="dot" style={{ background: c.color ?? "var(--color-ink-muted)" }} aria-hidden="true" />
                          <span>{c.name}</span>
                          {c.isFixed && <Badge>Fixed bill</Badge>}
                          {c.archived && <Badge tone="coral">Archived</Badge>}
                        </button>
                      </td>
                      <td style={{ minWidth: 220 }}>
                        {c.isFixed ? (
                          <span className="t-label muted">Counted in fixed bills</span>
                        ) : (
                          <div className="stack stack-4">
                            <span className="t-figure">{egp(s)}</span>
                            {budget ? <ProgressBar share={percent(s, budget)} label={`${c.name} budget used`} budget /> : null}
                          </div>
                        )}
                      </td>
                      <td className="num">{!c.isFixed && <AmountCell label={`${c.name} monthly budget`} initial={budget} onSave={save(c.id)} />}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="row-between">
            <Button icon="plus" onClick={() => openEditor()}>
              New category
            </Button>
            <label className="row t-label muted">
              <Switch label="Show archived categories" checked={showArchived} onChange={setShowArchived} />
              Show archived
            </label>
          </div>
          {income.length > 0 && (
            <div className="stack stack-8">
              <h3 className="t-body-m">Income categories</h3>
              <div className="chips">
                {income.map((c) => (
                  <button key={c.id} type="button" className="chip" onClick={() => openEditor(c)} title={c.settlesExpenses ? "Pays you back for an expense" : undefined}>
                    {c.name}
                    {c.settlesExpenses ? " · settles expenses" : ""}
                  </button>
                ))}
              </div>
            </div>
          )}
        </Section>

        <SpendingMoney plan={plan} month={month} />
      </div>

      <Drawer open={editing.open} onClose={() => setEditing((s) => ({ ...s, open: false }))} title={editing.cat ? "Edit category" : "New category"}>
        {editing.open && <CategoryForm key={editing.key} cat={editing.cat} onDone={() => setEditing((s) => ({ ...s, open: false }))} />}
      </Drawer>
    </>
  );
}

function SpendingMoney({ plan, month }: { plan: Plan; month: string }) {
  const [income, setIncome] = useState(plain(plan.expectedIncomeMinor));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const saveTotal = async (minor: number) => {
    const r = await setBudgetAction(month, null, minor);
    return r.ok ? null : r.error;
  };

  return (
    <Section title="Spending money">
      <div className="panel panel--padded">
        <Field label="Expected income a month (EGP)" hint={plan.expectedIncomeMinor ? undefined : `Not set: using what came in this month (${egp(plan.actualIncomeMinor)}).`}>
          {(id) => (
            <Input
              id={id}
              inputMode="decimal"
              value={income}
              placeholder="e.g. 14000"
              onChange={(e) => setIncome(e.target.value)}
              onBlur={() => {
                const minor = income.trim() === "" ? 0 : parseAmountToMinor(income);
                if (minor === null) return setError("Not a number");
                if (minor === plan.expectedIncomeMinor) return;
                setError(null);
                start(async () => {
                  const r = await setExpectedIncomeAction(minor);
                  if (!r.ok) setError(r.error);
                });
              }}
              style={{ opacity: pending ? 0.6 : 1 }}
            />
          )}
        </Field>
        {error && <p className="form-error">{error}</p>}
        <div className="stack stack-8">
          <div className="row-between">
            <span className="muted">Income</span>
            <span className="t-figure">{egp(plan.expectedIncomeMinor || plan.actualIncomeMinor)}</span>
          </div>
          <div className="row-between">
            <span className="muted">Fixed bills</span>
            <span className="t-figure">{plan.fixedBillsMinor ? `−${egp(plan.fixedBillsMinor)}` : egp(0)}</span>
          </div>
          <div className="row-between">
            <span className="muted">Savings goals</span>
            <span className="t-figure">{plan.savingsMinor ? `−${egp(plan.savingsMinor)}` : egp(0)}</span>
          </div>
          <div className="row-between" style={{ borderTop: "1px solid var(--color-line)", paddingTop: 8 }}>
            <span className="t-body-m">To spend this month</span>
            <span className="t-body-m c-nile">{egp(plan.spendableMinor)}</span>
          </div>
        </div>
        <Field label="Or set a fixed monthly spending budget (EGP)" hint="Overrides the figure above. Leave empty to use income − bills − savings.">
          {() => <AmountCell label="Monthly spending budget" initial={plan.totalBudgetMinor} onSave={saveTotal} />}
        </Field>
      </div>
    </Section>
  );
}

function CategoryForm({ cat, onDone }: { cat?: Category; onDone: () => void }) {
  const [name, setName] = useState(cat?.name ?? "");
  const [kind, setKind] = useState<Category["kind"]>(cat?.kind ?? "expense");
  const [color, setColor] = useState(cat?.color ?? COLORS[0]!);
  const [icon, setIcon] = useState(cat?.icon ?? "");
  const [isFixed, setFixed] = useState(cat?.isFixed ?? false);
  const [settlesExpenses, setSettles] = useState(cat?.settlesExpenses ?? false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      className="stack stack-16"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveCategoryAction(cat?.id ?? null, { name, kind, color, icon: icon || null, isFixed, settlesExpenses: kind === "income" && settlesExpenses, archived: cat ? false : undefined });
          if (r.ok) onDone();
          else setError(r.error);
        });
      }}
    >
      <Field label="Name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} required autoFocus />}</Field>
      {!cat && (
        <Field label="Type">
          {(id) => (
            <Select id={id} value={kind} onChange={(e) => setKind(e.target.value as Category["kind"])}>
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </Select>
          )}
        </Field>
      )}
      <div className="field">
        <span className="field__label">Colour</span>
        <div className="chips" role="radiogroup" aria-label="Colour">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={color === c}
              aria-label={c}
              onClick={() => setColor(c)}
              style={{ width: 28, height: 28, borderRadius: 14, background: c, boxShadow: color === c ? "0 0 0 2px var(--color-bg), 0 0 0 4px var(--color-ink)" : "none" }}
            />
          ))}
        </div>
      </div>
      <Field label="Icon" hint="A lucide icon name, e.g. shopping-basket, car, utensils">
        {(id) => <Input id={id} value={icon} onChange={(e) => setIcon(e.target.value)} />}
      </Field>
      {kind === "expense" && (
        <label className="row-between">
          <span className="stack stack-2">
            <span>Fixed bill</span>
            <span className="t-label muted">Rent, internet: not counted in the daily allowance</span>
          </span>
          <Switch label="Fixed bill" checked={isFixed} onChange={setFixed} />
        </label>
      )}
      {kind === "income" && (
        <label className="row-between">
          <span className="stack stack-2">
            <span>Settles an expense</span>
            <span className="t-label muted">Someone paying you back: income here can point at the expense it covers</span>
          </span>
          <Switch label="Settles an expense" checked={settlesExpenses} onChange={setSettles} />
        </label>
      )}
      {error && <p className="form-error">{error}</p>}
      <div className="row-between">
        {cat ? (
          <Button
            variant="danger"
            disabled={pending}
            onClick={() =>
              confirm(`Delete ${cat.name}? If transactions use it, it is archived instead.`) &&
              start(async () => {
                const r = await deleteCategoryAction(cat.id);
                if (r.ok) onDone();
                else setError(r.error);
              })
            }
          >
            Delete
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
      {!cat && <Empty>New categories appear in the transaction form and on the iPhone.</Empty>}
    </form>
  );
}
