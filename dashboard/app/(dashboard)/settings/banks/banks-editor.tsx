"use client";

import { useRef, useState, useTransition } from "react";
import { currencies, formatMoney, parseAmountToMinor, type Account, type Bank } from "@life/domain";
import { Badge, Button, Drawer, Empty, Field, Input, LogoChip, PageHeader, Section, Select, Switch } from "@/components/ui";
import { createBankAction, deleteAccountAction, deleteBankAction, saveAccountAction, updateBankAction, uploadBankLogoAction } from "../actions";

type Editing =
  | { kind: "bank"; bank: Bank }
  | { kind: "account"; account?: Account; bankId: string | null }
  | null;

const splitSenders = (s: string) => s.split(/[,\s]+/).map((x) => x.trim()).filter(Boolean);
import { bankChip } from "@/lib/chip";

export function BanksEditor({ banks, accounts }: { banks: Bank[]; accounts: Account[] }) {
  const [editing, setEditing] = useState<{ value: Editing; key: number }>({ value: null, key: 0 });
  const open = (value: Editing) => setEditing((s) => ({ value, key: s.key + 1 }));
  const close = () => setEditing((s) => ({ ...s, value: null }));
  const formRef = useRef<HTMLInputElement>(null);
  const cashAccounts = accounts.filter((a) => !a.bankId);

  return (
    <>
      <PageHeader
        kicker="Used to match bank SMS to the right account"
        title="Banks and accounts"
        actions={
          <Button variant="primary" onClick={() => formRef.current?.focus()}>
            Add bank
          </Button>
        }
      />
      <div className="grid-main-side">
        <div className="stack stack-24">
          {banks.map((b) => (
            <BankCard key={b.id} bank={b} accounts={accounts.filter((a) => a.bankId === b.id)} onEditBank={() => open({ kind: "bank", bank: b })} onAccount={(account) => open({ kind: "account", account, bankId: b.id })} />
          ))}
          <BankCard accounts={cashAccounts} onAccount={(account) => open({ kind: "account", account, bankId: null })} />
        </div>
        <AddBankForm nameRef={formRef} />
      </div>

      <Drawer
        open={!!editing.value}
        onClose={close}
        title={editing.value?.kind === "bank" ? `Edit ${editing.value.bank.name}` : editing.value?.kind === "account" && editing.value.account ? "Edit account" : "Add account"}
      >
        {editing.value?.kind === "bank" && <BankForm key={editing.key} bank={editing.value.bank} hasAccounts={accounts.some((a) => a.bankId === (editing.value as { bank: Bank }).bank.id)} onDone={close} />}
        {editing.value?.kind === "account" && <AccountForm key={editing.key} account={editing.value.account} bankId={editing.value.bankId} onDone={close} />}
      </Drawer>
    </>
  );
}

function BankCard({ bank, accounts, onEditBank, onAccount }: { bank?: Bank; accounts: Account[]; onEditBank?: () => void; onAccount: (a?: Account) => void }) {
  const [showArchived, setShowArchived] = useState(false);
  const visible = accounts.filter((a) => showArchived || !a.archived);
  const archivedCount = accounts.length - accounts.filter((a) => !a.archived).length;
  return (
    <section className="panel panel--padded" aria-labelledby={`bank-${bank?.id ?? "cash"}`}>
      <div className="row-between">
        <div className="row">
          <LogoChip large label={bank ? bankChip(bank.name, bank.smsSenders) : "Cash"} tone={bank ? "lapis" : "neutral"} src={bank?.logoUrl} />
          <div className="stack stack-2">
            <h2 className="t-section" id={`bank-${bank?.id ?? "cash"}`}>
              {bank?.name ?? "Cash and wallets"}
            </h2>
            <span className="t-label muted">SMS senders: {bank?.smsSenders.length ? bank.smsSenders.join(", ") : "none"}</span>
          </div>
        </div>
        <div className="row">
          {bank && (
            <Button size="sm" onClick={onEditBank}>
              Edit bank
            </Button>
          )}
          <Button size="sm" variant="primary" onClick={() => onAccount()}>
            Add account
          </Button>
        </div>
      </div>
      {visible.length === 0 ? (
        <Empty>No accounts yet.</Empty>
      ) : (
        <div className="panel--list stack">
          {visible.map((a) => (
            <div className="list-row" key={a.id}>
              <span className="list-row__label">
                {a.name}
                {a.last4 ? ` ••${a.last4}` : ""}{a.cardLast4 ? ` · card ••${a.cardLast4}` : ""} {a.isSavings && <Badge tone="brass">Savings</Badge>} {a.archived && <Badge>Archived</Badge>}
              </span>
              <span className="t-label muted">{a.currency}</span>
              <span className="t-figure">{formatMoney(a.balanceMinor, a.currency, { decimals: "always" })}</span>
              <Button size="sm" variant="ghost" onClick={() => onAccount(a)}>
                Edit
              </Button>
            </div>
          ))}
        </div>
      )}
      {archivedCount > 0 && (
        <label className="row t-label muted">
          <Switch label="Show archived accounts" checked={showArchived} onChange={setShowArchived} /> Show {archivedCount} archived
        </label>
      )}
    </section>
  );
}

function AddBankForm({ nameRef }: { nameRef: React.Ref<HTMLInputElement> }) {
  const [name, setName] = useState("");
  const [senders, setSenders] = useState("");
  const [color, setColor] = useState("#2F5DA8");
  const [number, setNumber] = useState("");
  const [currency, setCurrency] = useState("EGP");
  const [opening, setOpening] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function save() {
    const openingMinor = opening.trim() ? parseAmountToMinor(opening) : 0;
    if (openingMinor === null) return setError("The opening balance must be a number");
    const digits = number.replace(/\D/g, "");
    if (number && digits.length < 4) return setError("Enter at least the last 4 digits");
    setError(null);
    start(async () => {
      const r = await createBankAction(
        { name, smsSenders: splitSenders(senders), color },
        digits ? { name: "Current account", kind: "bank", number: digits, currency: currency as Account["currency"], openingBalanceMinor: openingMinor } : null,
      );
      if (!r.ok) return setError(r.error);
      setName("");
      setSenders("");
      setNumber("");
      setOpening("");
    });
  }

  return (
    <Section title="Add bank">
      <form
        className="panel panel--padded"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="Bank name">{(id) => <Input id={id} ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} placeholder="For example QNB" required />}</Field>
        <Field label="SMS sender names (as they appear in Messages)">
          {(id) => <Input id={id} value={senders} onChange={(e) => setSenders(e.target.value)} placeholder="QNB, QNBAA" />}
        </Field>
        <Field label="Colour">{(id) => <Input id={id} type="color" value={color} onChange={(e) => setColor(e.target.value)} style={{ height: 44, padding: 4 }} />}</Field>
        <hr style={{ border: 0, borderTop: "1px solid var(--color-line)", margin: 0 }} />
        <span className="t-section">First account</span>
        <Field label="Account or card number" hint="Stored encrypted, shown as ••1234. Optional: add accounts later.">
          {(id) => <Input id={id} value={number} onChange={(e) => setNumber(e.target.value)} inputMode="numeric" autoComplete="off" placeholder="Stored encrypted, shown as ••1234" />}
        </Field>
        <div className="grid-2" style={{ gap: 16 }}>
          <Field label="Currency">
            {(id) => (
              <Select id={id} value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Opening balance">{(id) => <Input id={id} value={opening} onChange={(e) => setOpening(e.target.value)} inputMode="decimal" placeholder="0.00" />}</Field>
        </div>
        {error && <p className="form-error">{error}</p>}
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving…" : "Save bank"}
        </Button>
      </form>
    </Section>
  );
}

function BankForm({ bank, hasAccounts, onDone }: { bank: Bank; hasAccounts: boolean; onDone: () => void }) {
  const [name, setName] = useState(bank.name);
  const [senders, setSenders] = useState(bank.smsSenders.join(", "));
  const [color, setColor] = useState(bank.color ?? "#2F5DA8");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, close = true) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) setError(r.error ?? "Something went wrong");
      else if (close) onDone();
    });

  return (
    <form
      className="stack stack-16"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => updateBankAction(bank.id, { name, smsSenders: splitSenders(senders), color }));
      }}
    >
      <Field label="Bank name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} required />}</Field>
      <Field label="SMS sender names" hint="Separate with commas. Case and dashes do not matter.">
        {(id) => <Input id={id} value={senders} onChange={(e) => setSenders(e.target.value)} />}
      </Field>
      <Field label="Colour">{(id) => <Input id={id} type="color" value={color} onChange={(e) => setColor(e.target.value)} style={{ height: 44, padding: 4 }} />}</Field>
      <div className="field">
        <span className="field__label">Logo</span>
        <div className="row">
          <LogoChip large label={bankChip(bank.name, bank.smsSenders)} src={bank.logoUrl} />
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/svg+xml,image/jpeg,image/webp"
            className="visually-hidden"
            aria-label="Logo file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const form = new FormData();
              form.set("file", file);
              run(() => uploadBankLogoAction(bank.id, form), false);
            }}
          />
          <Button size="sm" onClick={() => fileRef.current?.click()} disabled={pending}>
            Upload PNG or SVG
          </Button>
        </div>
      </div>
      {error && <p className="form-error">{error}</p>}
      <div className="row-between">
        <Button
          variant="danger"
          disabled={pending || hasAccounts}
          title={hasAccounts ? "Move or archive its accounts first" : undefined}
          onClick={() => confirm(`Delete ${bank.name} and its parser rules?`) && run(() => deleteBankAction(bank.id))}
        >
          Delete bank
        </Button>
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}

function AccountForm({ account, bankId, onDone }: { account?: Account; bankId: string | null; onDone: () => void }) {
  const [name, setName] = useState(account?.name ?? (bankId ? "Current account" : "Cash"));
  const [kind, setKind] = useState<Account["kind"]>(account?.kind ?? (bankId ? "bank" : "cash"));
  const [number, setNumber] = useState("");
  const [last4, setLast4] = useState(account?.last4 ?? "");
  const [cardLast4, setCardLast4] = useState(account?.cardLast4 ?? "");
  const [currency, setCurrency] = useState<string>(account?.currency ?? "EGP");
  const [opening, setOpening] = useState(account ? String(account.openingBalanceMinor / 100) : "");
  const [isSavings, setSavings] = useState(account?.isSavings ?? false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function save() {
    const openingMinor = opening.trim() ? parseAmountToMinor(opening.replace(/^-/, "")) : 0;
    if (openingMinor === null) return setError("The opening balance must be a number");
    const digits = number.replace(/\D/g, "");
    if (number && digits.length < 4) return setError("Enter at least the last 4 digits");
    if (last4 && !/^\d{4}$/.test(last4)) return setError("Last 4 digits must be 4 numbers");
    if (cardLast4 && !/^\d{4}$/.test(cardLast4)) return setError("Card digits must be 4 numbers");
    setError(null);
    const signedOpening = opening.trim().startsWith("-") ? -openingMinor : openingMinor;
    const input = {
      bankId,
      name,
      kind,
      currency: currency as Account["currency"],
      openingBalanceMinor: signedOpening,
      isSavings,
      cardLast4: cardLast4 || null,
      ...(digits ? { number: digits } : {}),
      ...(!digits && last4 ? { last4 } : {}),
    };
    start(async () => {
      const r = await saveAccountAction(account?.id ?? null, account ? { ...input, archived: false } : input);
      if (r.ok) onDone();
      else setError(r.error);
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
      <Field label="Name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} required autoFocus />}</Field>
      <div className="field-row">
        <Field label="Type">
          {(id) => (
            <Select id={id} value={kind} onChange={(e) => setKind(e.target.value as Account["kind"])}>
              <option value="bank">Bank account</option>
              <option value="card">Card</option>
              <option value="cash">Cash</option>
              <option value="wallet">Wallet</option>
            </Select>
          )}
        </Field>
        <Field label="Currency">
          {(id) => (
            <Select id={id} value={currency} onChange={(e) => setCurrency(e.target.value)} disabled={!!account}>
              {currencies.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      {(kind === "bank" || kind === "card") && (
        <>
          <Field label={account?.numberMasked ? `Account or card number (now ${account.numberMasked})` : "Account or card number"} hint="Stored encrypted; only the last 4 digits are ever shown. Leave empty to keep it.">
            {(id) => <Input id={id} value={number} onChange={(e) => setNumber(e.target.value)} inputMode="numeric" autoComplete="off" />}
          </Field>
          {!number && <Field label="Or just the last 4 digits (used to match SMS)">{(id) => <Input id={id} value={last4} onChange={(e) => setLast4(e.target.value)} inputMode="numeric" maxLength={4} />}</Field>}
          <Field label="Card last 4 digits" hint="The debit or credit card of this account. Card payment and ATM messages carry these digits, transfers carry the account's.">
            {(id) => <Input id={id} value={cardLast4} onChange={(e) => setCardLast4(e.target.value)} inputMode="numeric" maxLength={4} autoComplete="off" placeholder="3416" />}
          </Field>
        </>
      )}
      <Field label="Opening balance" hint="The balance before the first transaction you record here.">
        {(id) => <Input id={id} value={opening} onChange={(e) => setOpening(e.target.value)} inputMode="decimal" placeholder="0.00" />}
      </Field>
      <label className="row-between">
        <span className="stack stack-2">
          <span>Savings account</span>
          <span className="t-label muted">Money that comes in counts as saved, and money that leaves comes off</span>
        </span>
        <Switch label="Savings account" checked={isSavings} onChange={setSavings} />
      </label>
      {error && <p className="form-error">{error}</p>}
      <div className="row-between">
        {account ? (
          <Button
            variant="danger"
            disabled={pending}
            onClick={() =>
              confirm(`Delete ${account.name}? If it has transactions it is archived instead.`) &&
              start(async () => {
                const r = await deleteAccountAction(account.id);
                if (r.ok) onDone();
                else setError(r.error);
              })
            }
          >
            {account.archived ? "Delete" : "Delete or archive"}
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving…" : "Save account"}
        </Button>
      </div>
    </form>
  );
}
