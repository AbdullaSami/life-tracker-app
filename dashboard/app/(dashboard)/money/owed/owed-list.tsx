"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  addPerson,
  equalRows,
  expenseLabel,
  formatDayMonth,
  formatMoney,
  knownPeople,
  owedStatusLabel,
  owedShortMinor,
  owedText,
  parseAmountToMinor,
  parseSplitRows,
  rowsFromShares,
  todayIn,
  type OwedClosure,
  type OwedItem,
  type OwedOverview,
  type SplitRow,
  type Transaction,
} from "@life/domain";
import { Badge, Button, Drawer, Empty, Field, Input, Panel, ProgressBar, Section, Segmented, Select, StatTile, type Tone } from "@/components/ui";
import type { AccountOption } from "@/lib/money/accounts";
import { closeOwedAction, linkOwedPaybackAction, paybackCandidatesAction, recordOwedPaybackAction, removeOwedAction, setOwedAction, setSplitAction, unlinkOwedPaybackAction } from "../actions";
import { defaultPart, freeMinor, RecordedMoneyFields, useRecordedMoney } from "../recorded-money";
import { SplitFields } from "./split-fields";
import { PeoplePicker } from "../people-picker";

type Editing = { open: false } | { open: true; item: OwedItem | null; key: number };

const title = (e: Pick<Transaction, "merchant" | "note">) => e.merchant || e.note || "Expense";
const statusTone: Record<NonNullable<OwedItem["status"]>, Tone> = { open: "coral", paid: "nile", settled: "nile", forgiven: "neutral" };

export function OwedList({
  overview,
  expenses,
  accounts,
  timezone,
  focus,
  splitFirst = false,
}: {
  overview: OwedOverview;
  expenses: Transaction[];
  accounts: AccountOption[];
  timezone: string;
  focus: OwedItem | null;
  /** Opened from an expense's "Split this bill": start on the split. */
  splitFirst?: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<Editing>(focus ? { open: true, item: focus, key: 1 } : { open: false });
  const open = (item: OwedItem | null) => setEditing((s) => ({ open: true, item, key: (s.open ? s.key : 0) + 1 }));
  const close = () => {
    setEditing({ open: false });
    if (focus) router.replace("/money/owed"); // drop ?expense= so a refresh doesn't open it again
  };
  const day = (iso: string) => formatDayMonth(todayIn(timezone, new Date(iso)));
  const people = new Set(overview.open.flatMap((i) => (i.shares?.length ? i.shares.map((x) => x.name) : (i.owedBy ?? "").split(/[,،&]| and | و/).map((p) => p.trim()).filter(Boolean))));
  // Everyone you already have money with, to pick again when you add something new
  const known = knownPeople([...overview.open, ...overview.closed, ...overview.unmarked].flatMap((i) => (i.shares?.length ? i.shares.map((x) => x.name) : [i.owedBy])));

  return (
    <>
      <div className="stats" style={{ gridTemplateColumns: "repeat(2, 1fr)" }}>
        <StatTile label="Still owed to you" value={<span className="c-coral">{formatMoney(overview.totalRemainingMinor, overview.currency)}</span>} unit={overview.open.length ? `${overview.open.length} ${overview.open.length === 1 ? "expense" : "expenses"}` : "Nothing open"} />
        <StatTile label="People" value={String(people.size)} unit={people.size ? [...people].slice(0, 4).join(", ") + (people.size > 4 ? "…" : "") : "Nobody owes you"} />
      </div>

      <div className="row-between">
        <p className="t-label muted">Money that comes back is income in a category that settles expenses, pointed at the expense.</p>
        <Button variant="primary" icon="plus" onClick={() => open(null)}>
          Someone owes me
        </Button>
      </div>

      <Section title="Still owed">
        {overview.open.length === 0 ? (
          <Panel>
            <Empty>Nobody owes you anything right now.</Empty>
          </Panel>
        ) : (
          <div className="grid-2">
            {overview.open.map((i) => (
              <OwedCard key={i.expense.id} item={i} day={day} onOpen={() => open(i)} />
            ))}
          </div>
        )}
      </Section>

      {overview.unmarked.length > 0 && (
        <Section title="Money came back, amount owed not set">
          <Panel list>
            {overview.unmarked.map((i) => (
              <button key={i.expense.id} type="button" className="list-row" style={{ textAlign: "left", width: "100%" }} onClick={() => open(i)} aria-label={`Set what is owed for ${title(i.expense)}`}>
                <div className="row-between" style={{ flex: 1 }}>
                  <span className="stack stack-2">
                    <span className="t-body">{title(i.expense)}</span>
                    <span className="t-label muted">
                      {formatMoney(i.expense.amountMinor, i.expense.currency)} · {day(i.expense.occurredAt)} · {owedText({ ...i, currency: i.expense.currency })}
                    </span>
                  </span>
                  <span className="t-label c-nile">Set what is owed</span>
                </div>
              </button>
            ))}
          </Panel>
        </Section>
      )}

      {overview.closed.length > 0 && (
        <Section title="Paid back, settled or forgiven">
          <Panel list>
            {overview.closed.map((i) => (
              <button key={i.expense.id} type="button" className="list-row" style={{ textAlign: "left", width: "100%" }} onClick={() => open(i)} aria-label={`Open ${title(i.expense)}`}>
                <div className="row-between" style={{ flex: 1 }}>
                  <span className="stack stack-2">
                    <span className="t-body">
                      {title(i.expense)} · {i.owedBy}
                    </span>
                    <span className="t-label muted">
                      {day(i.expense.occurredAt)} · {owedText({ ...i, currency: i.expense.currency })}
                    </span>
                  </span>
                  {i.status && <Badge tone={statusTone[i.status]}>{owedStatusLabel[i.status]}</Badge>}
                </div>
              </button>
            ))}
          </Panel>
        </Section>
      )}

      <Drawer open={editing.open} onClose={close} title={editing.open && editing.item?.owedBy ? "Owed to me" : "Someone owes me"}>
        {editing.open && (
          <OwedForm key={editing.key} item={editing.item} expenses={expenses} accounts={accounts} timezone={timezone} onDone={close} splitFirst={splitFirst && editing.item?.expense.id === focus?.expense.id} people={known} />
        )}
      </Drawer>
    </>
  );
}

function OwedCard({ item, day, onOpen }: { item: OwedItem; day: (iso: string) => string; onOpen: () => void }) {
  const e = item.expense;
  const share = item.owedMinor ? (Math.min(item.paidBackMinor, item.owedMinor) / item.owedMinor) * 100 : 0;
  const f = (m: number) => formatMoney(m, e.currency);
  return (
    <button type="button" className="panel panel--padded stack stack-8" style={{ textAlign: "left" }} onClick={onOpen} aria-label={`Edit what ${item.owedBy} owes for ${title(e)}`}>
      <div className="row-between">
        <span className="t-body-m">{item.owedBy}</span>
        <span className="t-figure c-coral">{f(item.remainingMinor)}</span>
      </div>
      <span className="t-label muted">
        {title(e)} · {f(e.amountMinor)} · {day(e.occurredAt)}
      </span>
      <ProgressBar share={share} tone="nile" label={`Paid back of what ${item.owedBy} owes`} />
      <span className="t-label muted">{owedText({ ...item, currency: e.currency })}</span>
      {item.shares?.length ? (
        <span className="t-label muted">
          {item.shares.map((x) => `${x.name} ${x.status === "paid" ? "paid" : f(x.remainingMinor)}`).join(" · ")}
          {item.myShareMinor != null ? ` · your share ${f(item.myShareMinor)}` : ""}
        </span>
      ) : item.paybacks.length > 0 ? (
        <span className="t-label muted">
          {item.paybacks.map((p) => `${p.merchant || p.note || "Pay-back"} ${formatMoney(p.amountMinor, p.currency, { currency: false })} (${day(p.occurredAt)})`).join(" · ")}
        </span>
      ) : null}
    </button>
  );
}

function OwedForm({
  item,
  expenses,
  accounts,
  timezone,
  onDone,
  splitFirst,
  people,
}: {
  item: OwedItem | null;
  expenses: Transaction[];
  accounts: AccountOption[];
  timezone: string;
  onDone: () => void;
  splitFirst: boolean;
  people: string[];
}) {
  const [expenseId, setExpenseId] = useState(item?.expense.id ?? "");
  const expense = item?.expense ?? expenses.find((e) => e.id === expenseId);
  // One person (or several named together), or the bill split between people, you included
  const [mode, setMode] = useState<"one" | "split">(item?.shares?.length || splitFirst ? "split" : "one");
  const [rows, setRows] = useState<SplitRow[]>(() => (item?.shares?.length ? rowsFromShares(item.shares) : equalRows([], 2, item?.expense.amountMinor)));
  const [owedBy, setOwedBy] = useState(item?.owedBy ?? "");
  const [amount, setAmount] = useState(item?.owedMinor ? String(item.owedMinor / 100) : "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const marked = !!item?.status;
  // Recording money that came back: settle (Mark settled) also closes what's left, else only adds the money
  const [payback, setPayback] = useState<{ settle: boolean } | null>(null);
  const short = item ? owedShortMinor(item) : 0;

  function run(fn: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setError(null);
    start(async () => {
      const r = await fn();
      if (r.ok) onDone();
      else setError(r.error);
    });
  }

  function submit() {
    if (!expense) return setError("Pick the expense");
    if (mode === "split") {
      const parsed = parseSplitRows(rows, expense.amountMinor, expense.currency);
      if ("error" in parsed) return setError(parsed.error);
      return run(() => setSplitAction(expense.id, { people: parsed.people }));
    }
    if (!owedBy.trim()) return setError("Say who owes you");
    const amountMinor = parseAmountToMinor(amount || String(expense.amountMinor / 100), expense.currency);
    if (!amountMinor) return setError("Enter how much is owed");
    run(() => setOwedAction(expense.id, { owedBy: owedBy.trim(), amountMinor }));
  }

  const closeAs = (closed: OwedClosure | null) => expense && run(() => closeOwedAction(expense.id, closed));

  return (
    <form
      className="stack stack-16"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {item ? (
        <div className="stack stack-2">
          <span className="t-body-m">{title(item.expense)}</span>
          <span className="t-label muted">{expenseLabel(item.expense, timezone)}</span>
          {item.paidBackMinor > 0 && (
            <span className="t-label muted">
              {formatMoney(item.paidBackMinor, item.expense.currency)} came back from {item.paybacks.map((p) => p.merchant || "someone").join(", ")}
            </span>
          )}
          {item.paybacks.map((p) => (
            <span key={p.id} className="row-between t-label muted">
              <span>
                {formatDayMonth(todayIn(timezone, new Date(p.occurredAt)))} · {p.merchant || p.note || "Pay-back"} {formatMoney(p.amountMinor, p.currency)}
                {p.totalMinor > p.amountMinor ? ` of ${formatMoney(p.totalMinor, p.currency)}` : ""}
                {accounts.find((a) => a.id === p.accountId) ? ` · into ${accounts.find((a) => a.id === p.accountId)!.label}` : ""}
              </span>
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() =>
                  confirm("Unlink this money from the expense? It stays recorded in its account, and no longer pays this expense back. To remove it completely, delete it from Money.") &&
                  run(() => unlinkOwedPaybackAction(item.expense.id, p.id))
                }
              >
                Unlink
              </Button>
            </span>
          ))}
        </div>
      ) : (
        <Field label="Expense" hint="Expenses not fully paid back yet, newest first.">
          {(id) => (
            <Select
              id={id}
              value={expenseId}
              onChange={(e) => {
                setExpenseId(e.target.value);
                const picked = expenses.find((x) => x.id === e.target.value);
                setRows((r) => equalRows(r, r.length + 1, picked?.amountMinor));
              }}
              required
            >
              <option value="">Pick an expense</option>
              {expenses.map((e) => (
                <option key={e.id} value={e.id}>
                  {expenseLabel(e, timezone)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      {item?.shares?.length ? (
        <div className="stack stack-4">
          {item.shares.map((x) => (
            <span key={x.id} className="row-between t-label">
              <span>{x.name}</span>
              <span className={x.status === "open" ? "c-coral" : "muted"}>
                {formatMoney(x.shareMinor, item.expense.currency)}
                {x.status === "open" ? (x.paidBackMinor > 0 ? ` · ${formatMoney(x.remainingMinor, item.expense.currency)} left` : " · owes you") : ` · ${owedStatusLabel[x.status].toLowerCase()}`}
              </span>
            </span>
          ))}
          {item.myShareMinor != null && (
            <span className="row-between t-label">
              <span>You</span>
              <span className="muted">{formatMoney(item.myShareMinor, item.expense.currency)} · your share</span>
            </span>
          )}
        </div>
      ) : null}
      <Segmented
        label="Who owes you"
        value={mode}
        onChange={(v) => {
          setMode(v);
          setError(null);
        }}
        options={[
          { value: "one", label: "Someone owes me" },
          { value: "split", label: "Split the bill" },
        ]}
      />
      {mode === "split" ? (
        <SplitFields rows={rows} onRows={setRows} totalMinor={expense?.amountMinor} currency={expense?.currency} known={people} />
      ) : (
        <>
          <Field label="Who owes you" hint="One name, or several: Islam, Ahmed, Omar">
            {(id) => <Input id={id} value={owedBy} onChange={(e) => setOwedBy(e.target.value)} required autoFocus placeholder="Omar" />}
          </Field>
          <PeoplePicker names={people} onPick={(n) => setOwedBy((v) => addPerson(v, n))} />
          <Field label={`How much they owe${expense ? ` (${expense.currency})` : ""}`} hint={expense ? `Leave empty for the whole ${formatMoney(expense.amountMinor, expense.currency)}.` : undefined}>
            {(id) => <Input id={id} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={expense ? String(expense.amountMinor / 100) : undefined} />}
          </Field>
        </>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {marked && payback && item && (
        <PaybackForm
          item={item}
          accounts={accounts}
          settle={payback.settle}
          pending={pending}
          onCancel={() => setPayback(null)}
          timezone={timezone}
          onSave={(input) => run(() => recordOwedPaybackAction(item.expense.id, { ...input, settle: payback.settle }))}
          onLink={(input) => run(() => linkOwedPaybackAction(item.expense.id, { ...input, settle: payback.settle }))}
          onSettleWithoutMoney={payback.settle ? () => closeAs("settled") : undefined}
        />
      )}
      {marked && !payback && (
        <div className="row">
          {item!.status === "open" ? (
            <>
              <Button disabled={pending} onClick={() => setPayback({ settle: false })} title="Part of it came back, more is still owed">
                Money came back
              </Button>
              <Button disabled={pending} onClick={() => setPayback({ settle: true })}>
                Mark settled
              </Button>
              <Button variant="ghost" disabled={pending} onClick={() => closeAs("forgiven")}>
                Forgive
              </Button>
            </>
          ) : item!.status !== "paid" ? (
            <>
              {item!.status === "settled" && short > 0 && (
                <Button disabled={pending} onClick={() => setPayback({ settle: false })}>
                  Record money received
                </Button>
              )}
              <Button variant={item!.status === "settled" && short > 0 ? "ghost" : undefined} disabled={pending} onClick={() => closeAs(null)}>
                Open again
              </Button>
            </>
          ) : null}
        </div>
      )}
      <div className="row-between">
        {marked ? (
          <Button variant="danger" disabled={pending} onClick={() => confirm("Nobody owes you for this expense? The expense and what came back stay as they are.") && run(() => removeOwedAction(item!.expense.id))}>
            Not owed
          </Button>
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

/** How much came back and into which account. Defaults: what is still owed, into your cash. */
function PaybackForm({
  item,
  accounts,
  settle,
  pending,
  onCancel,
  onSave,
  onLink,
  onSettleWithoutMoney,
  timezone,
}: {
  item: OwedItem;
  accounts: AccountOption[];
  settle: boolean;
  pending: boolean;
  onCancel: () => void;
  onSave: (input: { amountMinor: number; accountId: string; shareId?: string }) => void;
  onLink: (input: { transactionId: string; amountMinor: number; shareId?: string }) => void;
  onSettleWithoutMoney?: () => void;
  timezone: string;
}) {
  const e = item.expense;
  // A split bill: who the money came from, and what that person still owes
  const shares = item.shares ?? [];
  const [shareId, setShareId] = useState((shares.find((x) => x.status === "open") ?? shares[0])?.id ?? "");
  const person = shares.find((x) => x.id === shareId);
  const short = person ? person.remainingMinor : owedShortMinor(item);
  const [amount, setAmount] = useState(short ? String(short / 100) : "");
  const [accountId, setAccountId] = useState((accounts.find((a) => a.kind === "cash") ?? accounts[0])?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const account = accounts.find((a) => a.id === accountId);
  // The money that came back: new money (cash, by hand), or money already recorded (an InstaPay from a bank message)
  const [source, setSource] = useState<"new" | "recorded">("new");
  const recorded = useRecordedMoney(() => paybackCandidatesAction(e.id), source === "recorded");
  const [txId, setTxId] = useState("");
  const [part, setPart] = useState("");

  function link() {
    const tx = recorded.list?.find((x) => x.id === txId);
    if (!tx) return setError("Pick the money that came back");
    const amountMinor = parseAmountToMinor(part, tx.currency);
    if (!amountMinor) return setError("Enter how much of it paid this back");
    if (amountMinor > freeMinor(tx)) return setError(freeMinor(tx) < tx.amountMinor ? `Only ${formatMoney(freeMinor(tx), tx.currency)} of it is still free` : `That's more than the ${formatMoney(tx.amountMinor, tx.currency)} you picked`);
    setError(null);
    onLink({ transactionId: tx.id, amountMinor, ...(person ? { shareId: person.id } : {}) });
  }

  function save() {
    if (source === "recorded") return link();
    const amountMinor = parseAmountToMinor(amount, e.currency);
    if (!amountMinor) return setError("Enter how much came back");
    if (!accountId) return setError("Pick the account it went into");
    setError(null);
    onSave({ amountMinor, accountId, ...(person ? { shareId: person.id } : {}) });
  }

  return (
    <div className="panel panel--padded stack stack-12">
      <span className="t-body-m">{settle ? "Settle it: how much came back?" : "Record money received"}</span>
      {shares.length > 0 && (
        <Field label="From">
          {(id) => (
            <Select
              id={id}
              value={shareId}
              onChange={(ev) => {
                setShareId(ev.target.value);
                const p = shares.find((x) => x.id === ev.target.value);
                if (p) setAmount(p.remainingMinor ? String(p.remainingMinor / 100) : "");
              }}
            >
              {shares.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} · {x.remainingMinor ? `${formatMoney(x.remainingMinor, e.currency)} left` : "paid"}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      <Segmented
        label="How the money came back"
        value={source}
        onChange={(v) => {
          setSource(v);
          setError(null);
        }}
        options={[
          { value: "new", label: "Cash or by hand" },
          { value: "recorded", label: "Already recorded" },
        ]}
      />
      {source === "recorded" ? (
        <>
          <RecordedMoneyFields
            list={recorded.list}
            error={recorded.error}
            accounts={accounts}
            timezone={timezone}
            transactionId={txId}
            onPick={(tx) => {
              setTxId(tx?.id ?? "");
              if (tx) setPart(defaultPart(tx, short, tx.currency === e.currency));
            }}
            amount={part}
            onAmount={setPart}
            leftMinor={short}
            currency={e.currency}
            kind="in"
          />
          {settle && short > 0 && <p className="t-label muted">If less than {formatMoney(short, e.currency)} came back, the rest is marked settled.</p>}
        </>
      ) : (
        <>
          <Field label={`Amount (${e.currency})`} hint={short ? `${formatMoney(short, e.currency)} is still owed.${settle ? " If less came back, the rest is marked settled." : ""}` : undefined}>
            {(id) => <Input id={id} inputMode="decimal" value={amount} onChange={(ev) => setAmount(ev.target.value)} autoFocus />}
          </Field>
          <Field label="Into account">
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
        </>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="row-between">
        <div className="row">
          <Button variant="ghost" disabled={pending} onClick={onCancel}>
            Cancel
          </Button>
          {onSettleWithoutMoney && (
            <Button variant="ghost" disabled={pending} onClick={onSettleWithoutMoney}>
              Settled, no money to record
            </Button>
          )}
        </div>
        <Button variant="primary" disabled={pending} onClick={save}>
          {pending ? "Saving…" : source === "recorded" ? "Link to this expense" : `Add to ${account?.name ?? "account"}`}
        </Button>
      </div>
    </div>
  );
}
