"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  canHaveAtmFee,
  currencies,
  formatDayTime,
  formatMoney,
  parseAmountToMinor,
  savingsDirection,
  type Category,
  type Direction,
  type SmsMessage,
  type Transaction,
  type TransactionInput,
} from "@life/domain";
import { Badge, Button, Empty, Field, Input, LogoChip, Select } from "@/components/ui";
import type { AccountOption } from "@/lib/money/accounts";
import { cx } from "@/lib/cx";
import { resolveReviewAction } from "./actions";
import { AtmFeeSwitch, SavingsSwitch } from "../money/savings-switch";
import { checkDuplicatesAction } from "../money/actions";
import { DuplicateWarning, lookupsFor } from "../money/history";

import { bankChip } from "@/lib/chip";

export function ReviewInbox({
  items,
  selectedId,
  accounts,
  categories,
  timezone,
}: {
  items: SmsMessage[];
  selectedId?: string;
  accounts: AccountOption[];
  categories: Category[];
  timezone: string;
}) {
  if (items.length === 0) {
    return (
      <div className="panel">
        <Empty>All bank messages are recorded. New ones that no rule can read will wait here.</Empty>
      </div>
    );
  }
  const selected = items.find((i) => i.id === selectedId) ?? items[0]!;
  return (
    <div className="two-pane">
      <section className="panel panel--list" aria-label="Messages to review">
        {items.map((m) => (
          <Link key={m.id} href={`/review-inbox?id=${m.id}`} scroll={false} className={cx("message-row", "message-row--new", m.id === selected.id && "message-row--selected")} aria-current={m.id === selected.id ? "true" : undefined}>
            <LogoChip label={bankChip(m.bankName ?? m.sender, [m.sender])} tone={m.bankName ? "lapis" : "neutral"} />
            <div className="message-row__text">
              <div className="row-between">
                <span className="message-row__name">{m.bankName ?? m.sender}</span>
                <span className="message-row__time">{formatDayTime(m.receivedAt, timezone)}</span>
              </div>
              <span className="message-row__preview clamp-2">{m.body}</span>
            </div>
          </Link>
        ))}
      </section>
      <ReviewForm key={selected.id} message={selected} accounts={accounts} categories={categories} timezone={timezone} />
    </div>
  );
}

function ReviewForm({ message, accounts, categories, timezone }: { message: SmsMessage; accounts: AccountOption[]; categories: Category[]; timezone: string }) {
  const s = message.suggestion ?? {};
  const router = useRouter();
  const [amount, setAmount] = useState(s.amountMinor ? String(s.amountMinor / 100) : "");
  const [currency, setCurrency] = useState(s.currency ?? accounts.find((a) => a.id === s.accountId)?.currency ?? "EGP");
  const [direction, setDirection] = useState<Direction>(s.direction ?? "out");
  const [accountId, setAccountId] = useState(s.accountId ?? "");
  const [toAccountId, setToAccountId] = useState("");
  const [merchant, setMerchant] = useState(s.merchant ?? "");
  const [categoryId, setCategoryId] = useState(s.categoryId ?? "");
  const [countsAsSavings, setCountsAsSavings] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // Already-recorded money that looks like this message (say you entered the withdrawal by hand)
  const [dups, setDups] = useState<{ items: Transaction[]; transaction: TransactionInput } | null>(null);
  const savingsMove = savingsDirection(direction, accounts.find((a) => a.id === accountId), accounts.find((a) => a.id === toAccountId));
  // A withdrawal at another bank's ATM (read from the message): its 5 EGP fee is saved with it
  const [atmFee, setAtmFee] = useState(!!s.atmFee);
  const withdrawalFee = canHaveAtmFee(direction, currency, accounts.find((a) => a.id === accountId), accounts.find((a) => a.id === toAccountId));
  const cats = categories.filter((c) => !c.archived && c.kind === (direction === "in" ? "income" : "expense"));

  function confirm() {
    const amountMinor = parseAmountToMinor(amount);
    if (!amountMinor) return setError("Enter the amount");
    if (!accountId) return setError("Pick the account");
    if (direction === "transfer" && !toAccountId) return setError("Pick the account the money went to");
    setError(null);
    setDups(null);
    const transaction: TransactionInput = {
      accountId,
      direction,
      amountMinor,
      currency: currency as (typeof currencies)[number],
      merchant: merchant || null,
      categoryId: direction === "transfer" ? null : categoryId || null,
      transferAccountId: direction === "transfer" ? toAccountId : null,
      occurredAt: message.receivedAt,
      countsAsSavings,
      atmFee: withdrawalFee ? atmFee : false,
    };
    start(async () => {
      const check = await checkDuplicatesAction({ ...transaction, direction });
      if (check.ok && check.data.length) return setDups({ items: check.data, transaction });
      await save(transaction);
    });
  }

  async function save(transaction: TransactionInput) {
    const r = await resolveReviewAction(message.id, { action: "confirm", transaction });
    if (!r.ok) return setError(r.error);
    router.replace("/review-inbox", { scroll: false });
  }

  function saveAnyway() {
    if (!dups) return;
    start(() => save({ ...dups.transaction, notDuplicateOf: dups.items.map((t) => t.id) }));
  }

  function ignore() {
    start(async () => {
      const r = await resolveReviewAction(message.id, { action: "ignore" });
      if (!r.ok) return setError(r.error);
      router.replace("/review-inbox", { scroll: false });
    });
  }

  const ruleHref = `/settings/parser-rules?${new URLSearchParams({ sample: message.body, ...(message.bankId ? { bankId: message.bankId } : {}) })}`;

  return (
    <section className="panel panel--padded" aria-labelledby="rv">
      <div className="row-between">
        <h2 className="t-section" id="rv">
          {message.bankName ?? message.sender} · {formatDayTime(message.receivedAt, timezone)}
        </h2>
        <Badge tone="brass">{s.reason ?? "No rule matched"}</Badge>
      </div>
      <p className="t-body muted">“{message.body}”</p>
      <form
        className="stack stack-16"
        onSubmit={(e) => {
          e.preventDefault();
          confirm();
        }}
      >
        <div className="grid-2" style={{ gap: 16 }}>
          <Field label="Amount">{(id) => <Input id={id} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />}</Field>
          <Field label="Currency">
            {(id) => (
              <Select id={id} value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Direction">
            {(id) => (
              <Select id={id} value={direction} onChange={(e) => setDirection(e.target.value as Direction)}>
                <option value="out">Out</option>
                <option value="in">In</option>
                <option value="transfer">Transfer</option>
              </Select>
            )}
          </Field>
          <Field label={direction === "transfer" ? "From account" : "Account"}>
            {(id) => (
              <Select id={id} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                <option value="">Choose…</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label} ({a.currency})
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {direction === "transfer" ? (
            <Field label="To account">
              {(id) => (
                <Select id={id} value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>
                  <option value="">Choose…</option>
                  {accounts
                    .filter((a) => a.id !== accountId)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label} ({a.currency})
                      </option>
                    ))}
                </Select>
              )}
            </Field>
          ) : (
            <>
              <Field label="Merchant">{(id) => <Input id={id} value={merchant} onChange={(e) => setMerchant(e.target.value)} />}</Field>
              <Field label="Category">
                {(id) => (
                  <Select id={id} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                    <option value="">No category</option>
                    {cats.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </>
          )}
        </div>
        {withdrawalFee && <AtmFeeSwitch checked={atmFee} onChange={setAtmFee} />}
        {savingsMove && <SavingsSwitch move={savingsMove} checked={countsAsSavings} onChange={setCountsAsSavings} />}
        <p className="t-label muted">
          {s.from === "rule" ? "Filled in from the rule that matched." : "Best guess from the message text. Nothing is saved until you confirm."}
          {s.balanceMinor && s.balanceMatches !== undefined
            ? s.balanceMatches
              ? ` The balance in the message (${formatMoney(s.balanceMinor, currency, { decimals: "always" })}) matches the computed balance.`
              : ` The balance in the message (${formatMoney(s.balanceMinor, currency, { decimals: "always" })}) does not match the computed balance: a transaction may be missing.`
            : ""}
        </p>
        {error && <p className="form-error">{error}</p>}
        {dups && (
          <DuplicateWarning
            items={dups.items}
            lookups={lookupsFor({ accounts, categories, timezone })}
            onSaveAnyway={saveAnyway}
            onCancel={() => setDups(null)}
            pending={pending}
          />
        )}
        <div className="row">
          <Button type="submit" variant="primary" disabled={pending}>
            Confirm and save
          </Button>
          <Button href={ruleHref}>Create a rule from this message</Button>
          <Button variant="danger" className="btn--ghost" onClick={ignore} disabled={pending}>
            Ignore
          </Button>
        </div>
      </form>
    </section>
  );
}
