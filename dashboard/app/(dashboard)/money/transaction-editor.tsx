"use client";

import {
  createContext,
  useContext,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import {
  canGetCashForInstapay,
  canHaveAtmFee,
  instapayCashNote,
  expenseLabel,
  formatMoney,
  fromLocalInput,
  parseAmountToMinor,
  savingsDirection,
  toLocalInput,
  type Category,
  type Collection,
  type Direction,
  type Project,
  type Transaction,
} from "@life/domain";
import {
  Button,
  Drawer,
  Icon,
  Field,
  Input,
  Segmented,
  Select,
  Textarea,
} from "@/components/ui";
import type { AccountOption } from "@/lib/money/accounts";
import { AtmFeeSwitch, SavingsSwitch } from "./savings-switch";
import { checkDuplicatesAction, deleteTransactionAction, saveTransactionAction } from "./actions";
import { DuplicateWarning, lookupsFor, TransactionHistory } from "./history";

type Ctx = { open: (tx?: Transaction) => void };
const EditorContext = createContext<Ctx>({ open: () => {} });
export const useTransactionEditor = () => useContext(EditorContext);

interface Lookups {
  accounts: AccountOption[];
  categories: Category[];
  timezone: string;
  /** Projects an expense can be tagged to, and the project payments still to collect (an income can mark one as collected). */
  projects?: Project[];
  payments?: Collection[];
  /** Expenses an income in a settling category can point at (not fully paid back yet). */
  settleable?: Transaction[];
}

/** Holds the add/edit drawer for the Money page. Any child can call useTransactionEditor().open(tx). */
export function TransactionEditorProvider({
  children,
  ...lookups
}: Lookups & { children: ReactNode }) {
  const [state, setState] = useState<{
    open: boolean;
    tx?: Transaction;
    key: number;
  }>({ open: false, key: 0 });
  return (
    <EditorContext.Provider
      value={{
        open: (tx) => setState((s) => ({ open: true, tx, key: s.key + 1 })),
      }}
    >
      {children}
      <Drawer
        open={state.open}
        onClose={() => setState((s) => ({ ...s, open: false }))}
        title={state.tx ? "Edit transaction" : "Add transaction"}
      >
        {state.open && (
          <TransactionForm
            key={state.key}
            tx={state.tx}
            {...lookups}
            onDone={() => setState((s) => ({ ...s, open: false }))}
          />
        )}
      </Drawer>
    </EditorContext.Provider>
  );
}

export function AddTransactionButton() {
  const { open } = useTransactionEditor();
  return (
    <Button variant="primary" icon="plus" onClick={() => open()}>
      Add transaction
    </Button>
  );
}

/** Deposit and withdraw are transfers between a bank account and your cash account, so they have their own buttons. */
type Mode = Direction | "deposit" | "withdraw";
const directionOptions: { value: Mode; label: string }[] = [
  { value: "out", label: "Expense" },
  { value: "in", label: "Income" },
  { value: "transfer", label: "Transfer" },
];
const cashMoveOptions: { value: Mode; label: string }[] = [
  { value: "deposit", label: "Deposit" },
  { value: "withdraw", label: "Withdraw" },
];

function TransactionForm({
  tx,
  accounts,
  categories,
  timezone,
  projects = [],
  payments = [],
  settleable = [],
  onDone,
}: Lookups & { tx?: Transaction; onDone: () => void }) {
  const active = accounts.filter(
    (a) =>
      !a.archived || a.id === tx?.accountId || a.id === tx?.transferAccountId,
  );
  const [mode, setMode] = useState<Mode>(tx?.direction ?? "out");
  const cashMove = mode === "deposit" || mode === "withdraw" ? mode : null;
  const direction: Direction = cashMove ? "transfer" : (mode as Direction);
  const bankAccounts = active.filter((a) => a.kind !== "cash");
  const [bankId, setBankId] = useState(bankAccounts[0]?.id ?? "");
  const [amount, setAmount] = useState(tx ? String(tx.amountMinor / 100) : "");
  const [accountId, setAccountId] = useState(
    tx?.accountId ??
      active.find((a) => a.kind === "cash")?.id ??
      active[0]?.id ??
      "",
  );
  const [toAccountId, setToAccountId] = useState(tx?.transferAccountId ?? "");
  const [categoryId, setCategoryId] = useState(tx?.categoryId ?? "");
  const [when, setWhen] = useState(
    toLocalInput(tx?.occurredAt ?? new Date().toISOString(), timezone),
  );
  const [merchant, setMerchant] = useState(tx?.merchant ?? "");
  const [note, setNote] = useState(tx?.note ?? "");
  const [projectId, setProjectId] = useState(tx?.projectId ?? "");
  const [paymentId, setPaymentId] = useState("");
  // With a project picked, only its payments are offered
  const shownPayments = projectId
    ? payments.filter((p) => p.projectId === projectId)
    : payments;
  const [countsAsSavings, setCountsAsSavings] = useState(
    tx?.countsAsSavings ?? true,
  );
  const [settlesId, setSettlesId] = useState(tx?.settlesTransactionId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const { open } = useTransactionEditor();
  const lookups = lookupsFor({ accounts, categories, projects, timezone });
  // Likely duplicates found when you pressed Save, and what you were saving
  const [dups, setDups] = useState<{ items: Transaction[]; input: Parameters<typeof saveTransactionAction>[1] } | null>(null);

  const kind = direction === "in" ? "income" : "expense";
  const cats = categories.filter(
    (c) => c.kind === kind && (!c.archived || c.id === categoryId),
  );
  // Income in a category like "Settling an account or an invoice": pick the expense it pays you back for.
  const settles =
    direction === "in" &&
    !!categories.find((c) => c.id === categoryId)?.settlesExpenses;
  const expenseOptions = [
    ...(tx?.settles && !settleable.some((e) => e.id === tx.settles!.id)
      ? [tx.settles]
      : []),
    ...settleable,
  ];
  const account = cashMove ? bankAccounts.find((a) => a.id === bankId) : active.find((a) => a.id === accountId);

  // A bank message about an ATM withdrawal: the money moved to your cash account, it was not spent.
  const cashAccounts = active.filter((a) => a.kind === "cash" && !a.archived);
  const cashAccount = cashAccounts[0];
  // You sent someone money by InstaPay and they gave you cash: it moved to the cash account you pick
  const [gotCashTo, setGotCashTo] = useState(cashAccount?.id ?? "");

  // Money moving into or out of a savings account: you choose whether it counts toward what you saved.
  const [fromAcc, toAcc] = cashMove
    ? cashMove === "deposit"
      ? [cashAccount, account]
      : [account, cashAccount]
    : [account, active.find((a) => a.id === toAccountId)];
  const savingsMove = savingsDirection(direction, fromAcc, toAcc);
  // Cash out of a bank account: taken at another bank's ATM, the bank keeps a 5 EGP fee
  const [atmFee, setAtmFee] = useState(!!tx?.atmFee);
  // No ATM fee for cash you got for an InstaPay transfer: no ATM was used
  const withdrawalFee = !tx?.instapay && canHaveAtmFee(direction, fromAcc?.currency ?? "", fromAcc, toAcc);
  const canGetCash = !cashMove && canGetCashForInstapay(tx?.instapay, direction, account, cashAccounts.length > 0);
  const canMarkWithdrawal =
    !canGetCash &&
    direction === "out" &&
    !!cashAccount &&
    account?.kind !== "cash" &&
    tx?.source === "sms";

  /** `asWithdrawal`: the money went to your cash account. `gotCash`: by InstaPay, to someone who gave you the cash. */
  function save(asWithdrawal = false, gotCash = false) {
    const amountMinor = parseAmountToMinor(amount);
    if (!amountMinor) return setError("Enter an amount, like 65 or 1,250.50");
    let from = accountId;
    let to = gotCash ? gotCashTo : asWithdrawal ? (cashAccount?.id ?? "") : toAccountId;
    if (cashMove) {
      // Deposit: cash goes into the bank account. Withdraw: cash comes out of it.
      if (!cashAccount) return setError("Add a cash account first");
      if (!bankId) return setError("Pick the bank account");
      [from, to] =
        cashMove === "deposit"
          ? [cashAccount.id, bankId]
          : [bankId, cashAccount.id];
    }
    if (!from) return setError("Pick an account");
    const dir: Direction = asWithdrawal || cashMove ? "transfer" : direction;
    if (dir === "transfer" && !to)
      return setError("Pick the account the money goes to");
    setError(null);
    setDups(null);
    const input: Parameters<typeof saveTransactionAction>[1] = {
      direction: dir,
      amountMinor,
      accountId: from,
      transferAccountId: dir === "transfer" ? to : null,
      categoryId: dir === "transfer" ? null : categoryId || null,
      occurredAt: fromLocalInput(when, timezone),
      merchant: dir === "transfer" ? null : merchant || null,
      note:
        note ||
        (gotCash
          ? instapayCashNote(merchant)
          : asWithdrawal || cashMove === "withdraw"
          ? "Cash withdrawal"
          : cashMove === "deposit"
            ? "Cash deposit"
            : null),
      projectId: dir === "transfer" ? null : projectId || null,
      collectionId: dir === "in" && paymentId ? paymentId : null,
      countsAsSavings,
      settlesTransactionId:
        dir === "in" && settles && settlesId ? settlesId : null,
      atmFee: gotCash ? false : withdrawalFee && !asWithdrawal ? atmFee : undefined,
    };
    // Look for the same money already recorded: when adding, or when an edit changes the amount, accounts, type or date
    const occurredAt = input.occurredAt!;
    const moved =
      !tx ||
      tx.amountMinor !== amountMinor ||
      tx.accountId !== from ||
      tx.direction !== dir ||
      (dir === "transfer" && tx.transferAccountId !== to) ||
      new Date(tx.occurredAt).getTime() !== new Date(occurredAt).getTime();
    start(async () => {
      if (moved) {
        const check = await checkDuplicatesAction({
          accountId: from,
          direction: dir,
          amountMinor,
          transferAccountId: dir === "transfer" ? to : null,
          occurredAt,
          excludeId: tx?.id,
        });
        if (check.ok && check.data.length) return setDups({ items: check.data, input });
      }
      await commit(input);
    });
  }

  async function commit(input: Parameters<typeof saveTransactionAction>[1]) {
    const res = await saveTransactionAction(tx?.id ?? null, input);
    if (res.ok) onDone();
    else setError(res.error);
  }

  function saveAnyway() {
    if (!dups) return;
    const { items, input } = dups;
    start(async () => {
      await commit({ ...input, notDuplicateOf: items.map((t) => t.id) });
      setDups(null);
    });
  }

  function remove() {
    if (
      !tx ||
      !confirm(
        `Delete ${tx.merchant ?? "this transaction"} (${formatMoney(tx.amountMinor, tx.currency)})?`,
      )
    )
      return;
    start(async () => {
      const res = await deleteTransactionAction(tx.id);
      if (res.ok) onDone();
      else setError(res.error);
    });
  }

  return (
    <form
      className="stack stack-16"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {tx?.isAdjustment && (
        <p className="t-label muted">Balance adjustment from a cash check. It changes the balance only, and is never counted as income, spending or saved.</p>
      )}
      <Segmented
        label="Type"
        value={mode}
        onChange={setMode}
        options={
          tx ? directionOptions : [...directionOptions, ...cashMoveOptions]
        }
      />
      <Field label={`Amount (${account?.currency ?? "EGP"})`}>
        {(id) => (
          <Input
            id={id}
            className="amount-field"
            inputMode="decimal"
            autoFocus={!tx}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0"
            required
          />
        )}
      </Field>
      {cashMove ? (
        <Field
          label="Bank account"
          hint={
            cashMove === "deposit"
              ? "Cash goes into this account"
              : "Cash comes out of this account into your cash account"
          }
        >
          {(id) => (
            <Select
              id={id}
              value={bankId}
              onChange={(e) => setBankId(e.target.value)}
            >
              {bankAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
      ) : (
        <div className="field-row">
          <Field label={direction === "transfer" ? "From" : "Account"}>
            {(id) => (
              <Select
                id={id}
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
              >
                {active.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {direction === "transfer" ? (
            <Field label="To">
              {(id) => (
                <Select
                  id={id}
                  value={toAccountId}
                  onChange={(e) => setToAccountId(e.target.value)}
                >
                  <option value="">Choose…</option>
                  {active
                    .filter((a) => a.id !== accountId)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                      </option>
                    ))}
                </Select>
              )}
            </Field>
          ) : (
            <Field label="Category">
              {(id) => (
                <Select
                  id={id}
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                >
                  <option value="">No category</option>
                  {cats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
        </div>
      )}
      {direction !== "transfer" && projects.length > 0 && (
        <Field
          label="Project"
          hint={
            direction === "out"
              ? "Counts against the project's budget"
              : "The project this money is for"
          }
        >
          {(id) => (
            <Select
              id={id}
              value={projectId}
              onChange={(e) => {
                setProjectId(e.target.value);
                // A payment belongs to one project: drop it when you switch to another
                if (
                  paymentId &&
                  payments.find((p) => p.id === paymentId)?.projectId !==
                    e.target.value
                )
                  setPaymentId("");
              }}
            >
              <option value="">No project</option>
              {projects
                .filter(
                  (p) =>
                    p.status === "active" ||
                    p.status === "on_hold" ||
                    p.id === tx?.projectId,
                )
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </Select>
          )}
        </Field>
      )}
      {direction === "in" && shownPayments.length > 0 && (
        <Field
          label="Project payment"
          hint="Marks the payment collected, and the milestone done once all its payments are in"
        >
          {(id) => (
            <Select
              id={id}
              value={paymentId}
              onChange={(e) => {
                const next = payments.find((p) => p.id === e.target.value);
                setPaymentId(e.target.value);
                if (next) setProjectId(next.projectId);
              }}
            >
              <option value="">Not a project payment</option>
              {shownPayments.map((p) => (
                <option key={p.id} value={p.id}>
                  {`${projects.find((x) => x.id === p.projectId)?.name ?? "Project"}: ${p.title} · ${formatMoney(p.amountMinor, p.currency)}`}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      {settles && (
        <Field
          label="Expense it settles"
          hint="The expense you paid that this money pays you back for. It can be paid back in parts."
        >
          {(id) => (
            <Select
              id={id}
              value={settlesId}
              onChange={(e) => setSettlesId(e.target.value)}
            >
              <option value="">No expense</option>
              {expenseOptions.map((e) => (
                <option key={e.id} value={e.id}>
                  {expenseLabel(e, timezone)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      {withdrawalFee && (
        <AtmFeeSwitch checked={atmFee} onChange={setAtmFee} />
      )}
      {canGetCash && cashAccounts.length > 1 && (
        <Field label="If you got cash for it, it went to">
          {(id) => (
            <Select id={id} value={gotCashTo} onChange={(e) => setGotCashTo(e.target.value)}>
              {cashAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      {savingsMove && (
        <SavingsSwitch
          move={savingsMove}
          checked={countsAsSavings}
          onChange={setCountsAsSavings}
        />
      )}
      <Field label="Date and time">
        {(id) => (
          <Input
            id={id}
            type="datetime-local"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
            required
          />
        )}
      </Field>
      {direction !== "transfer" && (
        <Field label={direction === "in" ? "From" : "Merchant"}>
          {(id) => (
            <Input
              id={id}
              value={merchant}
              onChange={(e) => setMerchant(e.target.value)}
              placeholder={
                direction === "in" ? "Splendid Ads" : "Carrefour Maadi"
              }
            />
          )}
        </Field>
      )}
      <Field label="Note">
        {(id) => (
          <Textarea
            id={id}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            style={{ fontFamily: "inherit", fontSize: 15, minHeight: 72 }}
          />
        )}
      </Field>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {dups && (
        <DuplicateWarning
          items={dups.items}
          lookups={lookups}
          onOpen={(t) => open(t)}
          onSaveAnyway={saveAnyway}
          onCancel={() => setDups(null)}
          pending={pending}
        />
      )}
      <div className="row-between">
        {tx ? (
          <Button variant="danger" onClick={remove} disabled={pending}>
            Delete
          </Button>
        ) : (
          <span />
        )}
        {canMarkWithdrawal && (
          <Button onClick={() => save(true)} disabled={pending}>
            Mark as cash withdrawal
          </Button>
        )}
        {canGetCash && (
          <Button onClick={() => save(true, true)} disabled={pending || !gotCashTo} title="They gave you the same amount in cash: it moves to your cash account, the InstaPay fee stays on the bank account">
            Got cash for it
          </Button>
        )}
        <Button type="submit" variant="primary" disabled={pending}>
          {pending
            ? "Saving…"
            : tx
              ? "Save changes"
              : direction === "in"
                ? "Save income"
                : cashMove === "deposit"
                  ? "Save deposit"
                  : cashMove === "withdraw"
                    ? "Save withdrawal"
                    : direction === "transfer"
                      ? "Save transfer"
                      : "Save expense"}
        </Button>
      </div>
      {tx?.debtId && (
        <a className="row-between t-label" href={`/money/i-owe?debt=${tx.debtId}`}>
          <span className="c-nile">{tx.direction === "in"
              ? "Money you borrowed: see the loan in I owe"
              : tx.linkAmountMinor
                ? `${formatMoney(tx.linkAmountMinor, tx.currency)} of it paid back a loan (the rest is spending): see it in I owe`
                : "Paid back on a loan: see it in I owe"}</span>
          <Icon name="chevron-right" size="sm" className="muted" />
        </a>
      )}
      {tx?.direction === "out" && !tx.debtId && (
        <a className="row-between t-label" href={`/money/owed?expense=${tx.id}`}>
          <span className="c-nile">Someone owes me for this</span>
          <Icon name="chevron-right" size="sm" className="muted" />
        </a>
      )}
      {tx?.direction === "out" && !tx.debtId && !tx.isAdjustment && (
        <a className="row-between t-label" href={`/money/owed?expense=${tx.id}&split=1`}>
          <span className="c-nile">Split this bill between people</span>
          <Icon name="chevron-right" size="sm" className="muted" />
        </a>
      )}
      {tx && <TransactionHistory txId={tx.id} lookups={lookups} onUndone={(t) => (t ? open(t) : onDone())} />}
    </form>
  );
}
