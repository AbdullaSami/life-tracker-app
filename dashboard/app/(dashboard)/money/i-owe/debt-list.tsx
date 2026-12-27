"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { debtShortMinor, debtStatusLabel, debtText, formatDayMonth, formatMoney, parseAmountToMinor, todayIn, type Debt, type DebtOverview, type OwedClosure } from "@life/domain";
import { Badge, Button, Drawer, Empty, Field, Input, Panel, ProgressBar, Section, Select, StatTile, type Tone } from "@/components/ui";
import type { AccountOption } from "@/lib/money/accounts";
import { borrowMoreAction, createDebtAction, removeDebtAction, repayDebtAction, updateDebtAction } from "../actions";

type Editing = { open: false } | { open: true; debt: Debt | null; key: number };
type Result = { ok: true } | { ok: false; error: string };

const statusTone: Record<Debt["status"], Tone> = { open: "coral", repaid: "nile", settled: "nile", forgiven: "neutral" };

/** The day picked, as a time: now for today (keeps the real time), else midday UTC (the same day in Cairo). */
const occurredAt = (day: string, today: string) => (!day || day === today ? undefined : `${day}T12:00:00.000Z`);

export function DebtList({ overview, accounts, timezone, focus }: { overview: DebtOverview; accounts: AccountOption[]; timezone: string; focus: Debt | null }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Editing>(focus ? { open: true, debt: focus, key: 1 } : { open: false });
  const open = (debt: Debt | null) => setEditing((s) => ({ open: true, debt, key: (s.open ? s.key : 0) + 1 }));
  const close = () => {
    setEditing({ open: false });
    if (focus) router.replace("/money/i-owe"); // drop ?debt= so a refresh doesn't open it again
  };
  const day = (iso: string) => formatDayMonth(todayIn(timezone, new Date(iso)));
  const people = overview.people;

  return (
    <>
      <div className="stats" style={{ gridTemplateColumns: "repeat(2, 1fr)" }}>
        <StatTile label="You still owe" value={<span className="c-coral">{formatMoney(overview.totalRemainingMinor, overview.currency)}</span>} unit={overview.open.length ? `${overview.open.length} ${overview.open.length === 1 ? "loan" : "loans"}` : "Nothing to pay back"} />
        <StatTile
          label="People"
          value={String(people.length)}
          unit={people.length ? people.slice(0, 3).map((p) => `${p.lender} ${formatMoney(p.remainingBaseMinor, overview.currency, { currency: false })}`).join(" · ") + (people.length > 3 ? "…" : "") : "You owe nobody"}
        />
      </div>

      <div className="row-between">
        <p className="t-label muted">Money you borrow raises the account it goes into, and paying it back takes it out. Neither counts as income, spending or saved.</p>
        <Button variant="primary" icon="plus" onClick={() => open(null)}>
          I borrowed money
        </Button>
      </div>

      <Section title="Still to pay back">
        {overview.open.length === 0 ? (
          <Panel>
            <Empty>You owe nobody right now.</Empty>
          </Panel>
        ) : (
          <div className="grid-2">
            {overview.open.map((d) => (
              <DebtCard key={d.id} debt={d} day={day} onOpen={() => open(d)} />
            ))}
          </div>
        )}
      </Section>

      {overview.closed.length > 0 && (
        <Section title="Paid back, settled or forgiven">
          <Panel list>
            {overview.closed.map((d) => (
              <button key={d.id} type="button" className="list-row" style={{ textAlign: "left", width: "100%" }} onClick={() => open(d)} aria-label={`Open the loan from ${d.lender}`}>
                <div className="row-between" style={{ flex: 1 }}>
                  <span className="stack stack-2">
                    <span className="t-body">
                      {d.lender}
                      {d.note ? ` · ${d.note}` : ""}
                    </span>
                    <span className="t-label muted">
                      {d.borrows[0] ? day(d.borrows[0].occurredAt) : day(d.createdAt)} · {debtText(d)}
                    </span>
                  </span>
                  <Badge tone={statusTone[d.status]}>{debtStatusLabel[d.status]}</Badge>
                </div>
              </button>
            ))}
          </Panel>
        </Section>
      )}

      <Drawer open={editing.open} onClose={close} title={editing.open && editing.debt ? `Borrowed from ${editing.debt.lender}` : "I borrowed money"}>
        {editing.open && <DebtForm key={editing.key} debt={editing.debt} accounts={accounts} timezone={timezone} onDone={close} />}
      </Drawer>
    </>
  );
}

function DebtCard({ debt, day, onOpen }: { debt: Debt; day: (iso: string) => string; onOpen: () => void }) {
  const f = (m: number) => formatMoney(m, debt.currency);
  const share = debt.borrowedMinor ? (Math.min(debt.repaidMinor, debt.borrowedMinor) / debt.borrowedMinor) * 100 : 0;
  const first = debt.borrows[0];
  return (
    <button type="button" className="panel panel--padded stack stack-8" style={{ textAlign: "left" }} onClick={onOpen} aria-label={`Open the loan from ${debt.lender}`}>
      <div className="row-between">
        <span className="t-body-m">{debt.lender}</span>
        <span className="t-figure c-coral">{f(debt.remainingMinor)}</span>
      </div>
      <span className="t-label muted">
        Borrowed {f(debt.borrowedMinor)}
        {first ? ` · ${day(first.occurredAt)}` : ""}
        {debt.note ? ` · ${debt.note}` : ""}
      </span>
      <ProgressBar share={share} tone="nile" label={`Paid back of what you borrowed from ${debt.lender}`} />
      <span className="t-label muted">{debtText(debt)}</span>
    </button>
  );
}

function DebtForm({ debt, accounts, timezone, onDone }: { debt: Debt | null; accounts: AccountOption[]; timezone: string; onDone: () => void }) {
  const today = todayIn(timezone);
  const [lender, setLender] = useState(debt?.lender ?? "");
  const [note, setNote] = useState(debt?.note ?? "");
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState((accounts.find((a) => a.kind === "cash") ?? accounts[0])?.id ?? "");
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [moving, setMoving] = useState<"repay" | "borrow" | null>(null);
  const account = accounts.find((a) => a.id === accountId);
  const label = (id: string) => accounts.find((a) => a.id === id)?.label ?? "Account";
  const day = (iso: string) => formatDayMonth(todayIn(timezone, new Date(iso)));

  function run(fn: () => Promise<Result>) {
    setError(null);
    start(async () => {
      const r = await fn();
      if (r.ok) onDone();
      else setError(r.error);
    });
  }

  function submit() {
    if (!lender.trim()) return setError("Say who lent you the money");
    if (debt) return run(() => updateDebtAction(debt.id, { lender: lender.trim(), note: note.trim() || null }));
    const amountMinor = parseAmountToMinor(amount, account?.currency);
    if (!amountMinor) return setError("Enter how much you borrowed");
    if (!accountId) return setError("Pick the account it went into");
    run(() => createDebtAction({ lender: lender.trim(), amountMinor, accountId, note: note.trim() || undefined, occurredAt: occurredAt(date, today) }));
  }

  const closeAs = (closed: OwedClosure | null) => debt && run(() => updateDebtAction(debt.id, { closed }));
  const moves = debt
    ? [...debt.borrows.map((m) => ({ ...m, kind: "Borrowed" })), ...debt.repayments.map((m) => ({ ...m, kind: "Paid back" }))].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
    : [];

  return (
    <form
      className="stack stack-16"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {debt && (
        <div className="stack stack-2">
          <span className="t-body-m">{debtText(debt)}</span>
          {moves.map((m) => (
            <span key={m.id} className="t-label muted">
              {day(m.occurredAt)} · {m.kind} {formatMoney(m.amountMinor, m.currency)} · {m.kind === "Borrowed" ? "into" : "from"} {label(m.accountId)}
            </span>
          ))}
        </div>
      )}
      <Field label="Who lent it">{(id) => <Input id={id} value={lender} onChange={(e) => setLender(e.target.value)} required autoFocus={!debt} placeholder="Omar" />}</Field>
      {!debt && (
        <>
          <Field label={`How much${account ? ` (${account.currency})` : ""}`}>{(id) => <Input id={id} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />}</Field>
          <Field label="Into account" hint="Its balance goes up. This is not income.">
            {(id) => (
              <Select id={id} value={accountId} onChange={(e) => setAccountId(e.target.value)} required>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Day">{(id) => <Input id={id} type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />}</Field>
        </>
      )}
      <Field label="Note" hint="Optional: what it was for.">
        {(id) => <Input id={id} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For the apartment" />}
      </Field>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {debt && moving && (
        <MoveForm
          debt={debt}
          kind={moving}
          accounts={accounts.filter((a) => a.currency === debt.currency)}
          timezone={timezone}
          pending={pending}
          onCancel={() => setMoving(null)}
          onSave={(input) => run(() => (moving === "repay" ? repayDebtAction(debt.id, input) : borrowMoreAction(debt.id, input)))}
        />
      )}
      {debt && !moving && (
        <div className="row">
          {debt.status === "open" && (
            <>
              <Button variant="primary" disabled={pending} onClick={() => setMoving("repay")}>
                Pay back
              </Button>
              <Button disabled={pending} onClick={() => setMoving("borrow")}>
                Borrowed more
              </Button>
              <Button variant="ghost" disabled={pending} onClick={() => closeAs("settled")} title="Paid outside the app">
                Mark settled
              </Button>
              <Button variant="ghost" disabled={pending} onClick={() => closeAs("forgiven")}>
                Forgiven
              </Button>
            </>
          )}
          {debt.status === "settled" && debtShortMinor(debt) > 0 && (
            <Button disabled={pending} onClick={() => setMoving("repay")}>
              Record money paid back
            </Button>
          )}
          {(debt.status === "settled" || debt.status === "forgiven") && (
            <Button variant="ghost" disabled={pending} onClick={() => closeAs(null)}>
              Open again
            </Button>
          )}
        </div>
      )}
      <div className="row-between">
        {debt ? (
          <Button
            variant="danger"
            disabled={pending}
            onClick={() => confirm("Remove this loan? The money it recorded (borrowed and paid back) is deleted too. You can restore each one from its history.") && run(() => removeDebtAction(debt.id))}
          >
            Remove
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" variant={debt ? undefined : "primary"} disabled={pending}>
          {pending ? "Saving…" : debt ? "Save name and note" : `Add to ${account?.name ?? "account"}`}
        </Button>
      </div>
    </form>
  );
}

/** Paying back (or borrowing more): how much, which account, which day. Defaults: what is still owed, from your cash. */
function MoveForm({
  debt,
  kind,
  accounts,
  timezone,
  pending,
  onCancel,
  onSave,
}: {
  debt: Debt;
  kind: "repay" | "borrow";
  accounts: AccountOption[];
  timezone: string;
  pending: boolean;
  onCancel: () => void;
  onSave: (input: { amountMinor: number; accountId: string; occurredAt?: string }) => void;
}) {
  const today = todayIn(timezone);
  const short = debtShortMinor(debt);
  const [amount, setAmount] = useState(kind === "repay" && short ? String(short / 100) : "");
  const [accountId, setAccountId] = useState((accounts.find((a) => a.kind === "cash") ?? accounts[0])?.id ?? "");
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const account = accounts.find((a) => a.id === accountId);

  function save() {
    const amountMinor = parseAmountToMinor(amount, debt.currency);
    if (!amountMinor) return setError(kind === "repay" ? "Enter how much you paid back" : "Enter how much you borrowed");
    if (!accountId) return setError(`Pick an account in ${debt.currency}`);
    setError(null);
    onSave({ amountMinor, accountId, occurredAt: occurredAt(date, today) });
  }

  return (
    <div className="panel panel--padded stack stack-12">
      <span className="t-body-m">{kind === "repay" ? `Pay back ${debt.lender}` : `Borrowed more from ${debt.lender}`}</span>
      <Field label={`Amount (${debt.currency})`} hint={kind === "repay" && short ? `${formatMoney(short, debt.currency)} is still to pay back.` : undefined}>
        {(id) => <Input id={id} inputMode="decimal" value={amount} onChange={(ev) => setAmount(ev.target.value)} autoFocus />}
      </Field>
      <Field label={kind === "repay" ? "From account" : "Into account"} hint={kind === "repay" ? "Its balance goes down. This is not spending." : undefined}>
        {(id) => (
          <Select id={id} value={accountId} onChange={(ev) => setAccountId(ev.target.value)} required>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Day">{(id) => <Input id={id} type="date" value={date} max={today} onChange={(ev) => setDate(ev.target.value)} />}</Field>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="row-between">
        <Button variant="ghost" disabled={pending} onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" disabled={pending} onClick={save}>
          {pending ? "Saving…" : kind === "repay" ? `Pay from ${account?.name ?? "account"}` : `Add to ${account?.name ?? "account"}`}
        </Button>
      </div>
    </div>
  );
}
