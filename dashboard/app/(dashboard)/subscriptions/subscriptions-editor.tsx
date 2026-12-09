"use client";

import { createContext, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import {
  currencies,
  daysBetween,
  DUE_SOON_DAYS,
  dueInLabel,
  formatDueDate,
  formatMoney,
  hasPriceChange,
  parseAmountToMinor,
  priceChangeTitle,
  subscriptionAmountLabel,
  subscriptionBadge,
  subscriptionChip,
  subscriptionKindLabel,
  type BillingCycle,
  type Category,
  type IsoDate,
  type Subscription,
  type SubscriptionKind,
  type SubscriptionPayment,
  type SubscriptionStatus,
} from "@life/domain";
import { Badge, Button, Drawer, Empty, Field, Input, LogoChip, Segmented, Select, Switch } from "@/components/ui";
import type { AccountOption } from "@/lib/money/accounts";
import { useSetParams } from "../money/toolbar";
import {
  deleteSubscriptionAction,
  markPaidAction,
  paymentsAction,
  saveSubscriptionAction,
  undoPaymentAction,
  uploadSubscriptionLogoAction,
} from "./actions";

interface Lookups {
  accounts: AccountOption[];
  categories: Category[];
  today: IsoDate;
}

const EditorContext = createContext<{ open: (id?: string) => void }>({ open: () => {} });
const useEditor = () => useContext(EditorContext);

/**
 * Holds the add / detail drawer. The drawer keeps the item's id and reads it from `subs`, so after
 * marking it paid (the page refreshes) it shows the new due date straight away.
 */
export function SubscriptionEditorProvider({ subs, children, ...lookups }: Lookups & { subs: Subscription[]; children: ReactNode }) {
  const [state, setState] = useState<{ open: boolean; id?: string; key: number }>({ open: false, key: 0 });
  const close = () => setState((s) => ({ ...s, open: false }));
  const sub = state.id ? subs.find((x) => x.id === state.id) : undefined;
  return (
    <EditorContext.Provider value={{ open: (id) => setState((s) => ({ open: true, id, key: s.key + 1 })) }}>
      {children}
      <Drawer open={state.open} onClose={close} title={sub ? sub.name : "Add subscription or bill"}>
        {state.open && (
          <div className="stack stack-24" key={state.key}>
            {sub && <SubscriptionDetail sub={sub} {...lookups} />}
            {state.id && !sub ? <Empty>This item was deleted.</Empty> : <SubscriptionForm sub={sub} {...lookups} onDone={close} />}
          </div>
        )}
      </Drawer>
    </EditorContext.Provider>
  );
}

export function AddSubscriptionButton() {
  const { open } = useEditor();
  return (
    <Button variant="primary" icon="plus" onClick={() => open()}>
      Add subscription or bill
    </Button>
  );
}

// ---------- Filters and table ----------
export function SubscriptionFilters({ kind, status }: { kind: SubscriptionKind | null; status: SubscriptionStatus }) {
  const setParams = useSetParams();
  return (
    <div className="toolbar">
      <div style={{ width: 320 }}>
        <Segmented
          label="Type"
          value={kind ?? "all"}
          onChange={(v) => setParams({ kind: v === "all" ? null : v })}
          options={[
            { value: "all", label: "All" },
            { value: "subscription", label: "Subscriptions" },
            { value: "bill", label: "Bills" },
          ]}
        />
      </div>
      <Select aria-label="Status" value={status} onChange={(e) => setParams({ status: e.target.value === "active" ? null : e.target.value })}>
        <option value="active">Active</option>
        <option value="paused">Paused</option>
        <option value="cancelled">Cancelled</option>
      </Select>
    </div>
  );
}

const chipTone = (s: Subscription) => (s.status !== "active" ? "neutral" : hasPriceChange(s) ? "coral" : s.kind === "bill" ? "lapis" : "neutral");

export function SubscriptionTable({ items, accounts, today, empty }: { items: Subscription[]; accounts: AccountOption[]; today: IsoDate; empty: "none" | "filtered" }) {
  const { open } = useEditor();
  const account = new Map(accounts.map((a) => [a.id, a]));
  if (items.length === 0) {
    return (
      <div className="table-wrap">
        <Empty>
          {empty === "none" ? "No subscriptions or bills yet. Add Netflix, iCloud, your internet or electricity bill…" : "Nothing here. Change the filters to see the rest."}
        </Empty>
      </div>
    );
  }
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Cycle</th>
            <th>Next due</th>
            <th>Paid from</th>
            <th>Status</th>
            <th className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {items.map((s) => {
            const badge = subscriptionBadge(s, today);
            const openRow = () => open(s.id);
            return (
              <tr
                key={s.id}
                className="is-clickable"
                tabIndex={0}
                aria-label={`Open ${s.name}`}
                onClick={openRow}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    openRow();
                  }
                }}
              >
                <td>
                  <div className="cell-main">
                    <LogoChip square label={subscriptionChip(s.name)} tone={chipTone(s)} src={s.logoUrl} />
                    <div className="stack stack-2">
                      <span>{s.name}</span>
                      <span className="t-label muted">{subscriptionKindLabel(s, today)}</span>
                    </div>
                  </div>
                </td>
                <td>{s.cycle === "yearly" ? "Yearly" : "Monthly"}</td>
                <td>{formatDueDate(s.nextDueOn, today)}</td>
                <td>{s.accountId ? (account.get(s.accountId)?.label ?? "—") : <span className="muted">Not set</span>}</td>
                <td>
                  <Badge tone={badge.tone}>{badge.label}</Badge>
                </td>
                <td className="num">
                  <span className="amount">{subscriptionAmountLabel(s)}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ---------- Banners ----------
/** Price changes (coral), overdue items (coral) and free trials ending within 3 days (brass). At most three. */
export function SubscriptionBanners({ subs, today }: { subs: Subscription[]; today: IsoDate }) {
  const { open } = useEditor();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const active = subs.filter((s) => s.status === "active");
  const banners: ReactNode[] = [];

  for (const s of active.filter(hasPriceChange)) {
    banners.push(
      <ActionBanner
        key={`price-${s.id}`}
        tone="coral"
        title={priceChangeTitle(s)}
        sub="Update the amount, or keep watching for another month."
        action="Update amount"
        disabled={pending}
        onAction={() =>
          start(async () => {
            const r = await saveSubscriptionAction(s.id, { amountMinor: s.lastChargedMinor! });
            setError(r.ok ? null : r.error);
          })
        }
      />,
    );
  }
  for (const s of active.filter((x) => !(x.trialEndsOn && x.trialEndsOn >= today) && x.nextDueOn < today)) {
    banners.push(
      <ActionBanner
        key={`late-${s.id}`}
        tone="coral"
        title={`${s.name}: ${dueInLabel(s.nextDueOn, today).toLowerCase()}`}
        sub={`${subscriptionAmountLabel(s)}, and no matching bank SMS yet.`}
        action="Mark as paid"
        onAction={() => open(s.id)}
      />,
    );
  }
  for (const s of active.filter((x) => x.trialEndsOn && x.trialEndsOn >= today && daysBetween(today, x.trialEndsOn) <= DUE_SOON_DAYS)) {
    banners.push(
      <ActionBanner
        key={`trial-${s.id}`}
        tone="brass"
        title={`${s.name} free trial ends ${formatDueDate(s.trialEndsOn!, today)}`}
        sub={`Cancel before then, or it costs ${formatMoney(s.amountMinor, s.currency)} ${s.cycle}.`}
        action="Open"
        onAction={() => open(s.id)}
      />,
    );
  }
  if (!banners.length) return null;
  return (
    <>
      {banners.slice(0, 3)}
      {error && <p className="form-error">{error}</p>}
    </>
  );
}

function ActionBanner({ tone, title, sub, action, onAction, disabled }: { tone: "brass" | "coral"; title: string; sub: string; action: string; onAction: () => void; disabled?: boolean }) {
  return (
    <div className={tone === "coral" ? "banner banner--coral" : "banner"} role="status">
      <div className="stack stack-2">
        <span className="banner__title">{title}</span>
        <span className="banner__sub">{sub}</span>
      </div>
      <button type="button" className="banner__action" onClick={onAction} disabled={disabled}>
        {action}
      </button>
    </div>
  );
}

// ---------- Detail: mark as paid, payments, pause ----------
function SubscriptionDetail({ sub, accounts, today }: Lookups & { sub: Subscription }) {
  const account = accounts.find((a) => a.id === sub.accountId);
  const badge = subscriptionBadge(sub, today);
  const [payments, setPayments] = useState<SubscriptionPayment[] | null>(null);
  const [amount, setAmount] = useState(String((hasPriceChange(sub) ? sub.lastChargedMinor! : sub.amountMinor) / 100));
  const [paidOn, setPaidOn] = useState(today);
  // No bank SMS will come for it (no merchant text, or paid in cash): add the expense too.
  const [record, setRecord] = useState(!sub.merchantMatch || account?.kind === "cash" || account?.kind === "wallet");
  const [fromAccount, setFromAccount] = useState(sub.accountId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // Reload the history whenever the item changes (paid, undone).
  useEffect(() => {
    let live = true;
    paymentsAction(sub.id).then((r) => {
      if (!live) return;
      if (r.ok) setPayments(r.data);
      else setError(r.error);
    });
    return () => {
      live = false;
    };
  }, [sub.id, sub.nextDueOn]);

  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    start(async () => {
      const r = await fn();
      setError(r.ok ? null : r.error);
    });

  function pay() {
    const amountMinor = parseAmountToMinor(amount);
    if (!amountMinor) return setError("Enter the amount paid");
    if (record && !fromAccount) return setError("Pick the account it was paid from");
    run(() => markPaidAction(sub.id, { amountMinor, paidOn, recordTransaction: record, accountId: record ? fromAccount : undefined }));
  }

  return (
    <div className="stack stack-16">
      <div className="row">
        <LogoChip large square label={subscriptionChip(sub.name)} tone={chipTone(sub)} src={sub.logoUrl} />
        <div className="stack stack-2" style={{ flex: 1 }}>
          <span className="t-body-m">
            {subscriptionAmountLabel(sub)} {sub.cycle}
          </span>
          <span className="t-label muted">
            Next due {formatDueDate(sub.nextDueOn, today)}
            {account ? ` · ${account.label}` : ""}
          </span>
        </div>
        <Badge tone={badge.tone}>{badge.label}</Badge>
      </div>

      {sub.status !== "cancelled" && (
        <div className="panel panel--padded stack stack-12">
          <span className="t-body-m">Mark {formatDueDate(sub.nextDueOn, today)} as paid</span>
          <div className="field-row">
            <Field label={`Amount (${sub.currency})`}>{(id) => <Input id={id} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>
            <Field label="Paid on">{(id) => <Input id={id} type="date" max={today} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />}</Field>
          </div>
          <div className="row-between">
            <span className="t-label">Also add it to Money as an expense</span>
            <Switch checked={record} onChange={setRecord} label="Also add it to Money as an expense" />
          </div>
          {record && (
            <Field label="Paid from">
              {(id) => (
                <Select id={id} value={fromAccount} onChange={(e) => setFromAccount(e.target.value)}>
                  <option value="">Choose an account</option>
                  {accounts
                    .filter((a) => !a.archived || a.id === fromAccount)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                      </option>
                    ))}
                </Select>
              )}
            </Field>
          )}
          {!record && sub.merchantMatch && <span className="t-caption muted">Bank SMS from “{sub.merchantMatch}” mark it paid on their own.</span>}
          <Button variant="primary" onClick={pay} disabled={pending}>
            {pending ? "Saving…" : "Mark as paid"}
          </Button>
        </div>
      )}

      <div className="stack stack-8">
        <span className="t-body-m">Payments</span>
        {payments === null ? (
          <div className="panel" aria-busy="true" style={{ minHeight: 48 }} />
        ) : payments.length === 0 ? (
          <span className="t-label muted">No payments yet.</span>
        ) : (
          <div className="panel panel--list">
            {payments.map((x, i) => (
              <div className="list-row" key={x.id}>
                <div className="list-row__label stack stack-2">
                  <span>{formatDueDate(x.paidOn, today)}</span>
                  <span className="t-label muted">
                    {x.matched ? "Matched from bank SMS" : x.transactionId ? "Marked by hand, added to Money" : "Marked by hand"}
                    {x.dueOn && x.dueOn !== x.paidOn ? ` · due ${formatDueDate(x.dueOn, today)}` : ""}
                  </span>
                </div>
                <span className="t-figure">{formatMoney(x.amountMinor, x.currency)}</span>
                {i === 0 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    aria-label={`Undo the payment of ${formatDueDate(x.paidOn, today)}`}
                    onClick={() => confirm("Undo this payment? Its transaction stays in Money.") && run(() => undoPaymentAction(sub.id, x.id))}
                  >
                    Undo
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="row">
        {sub.status === "active" ? (
          <>
            <Button size="sm" disabled={pending} onClick={() => run(() => saveSubscriptionAction(sub.id, { status: "paused" }))}>
              Pause
            </Button>
            <Button size="sm" variant="danger" disabled={pending} onClick={() => confirm(`Mark ${sub.name} as cancelled?`) && run(() => saveSubscriptionAction(sub.id, { status: "cancelled" }))}>
              Mark as cancelled
            </Button>
          </>
        ) : (
          <Button size="sm" disabled={pending} onClick={() => run(() => saveSubscriptionAction(sub.id, { status: "active" }))}>
            Resume
          </Button>
        )}
      </div>
      {error && <p className="form-error">{error}</p>}
    </div>
  );
}

// ---------- Add / edit ----------
function SubscriptionForm({ sub, accounts, categories, onDone }: Lookups & { sub?: Subscription; onDone: () => void }) {
  const [name, setName] = useState(sub?.name ?? "");
  const [kind, setKind] = useState<SubscriptionKind>(sub?.kind ?? "subscription");
  const [amount, setAmount] = useState(sub ? String(sub.amountMinor / 100) : "");
  const [currency, setCurrency] = useState<Subscription["currency"]>(sub?.currency ?? "EGP");
  const [varies, setVaries] = useState(sub?.amountVaries ?? false);
  const [cycle, setCycle] = useState<BillingCycle>(sub?.cycle ?? "monthly");
  const [nextDueOn, setNextDueOn] = useState(sub?.nextDueOn ?? "");
  const [trialEndsOn, setTrialEndsOn] = useState(sub?.trialEndsOn ?? "");
  const [accountId, setAccountId] = useState(sub?.accountId ?? "");
  const [categoryId, setCategoryId] = useState(sub?.categoryId ?? "");
  const [merchantMatch, setMerchantMatch] = useState(sub?.merchantMatch ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  function submit() {
    const amountMinor = parseAmountToMinor(amount);
    if (!amountMinor) return setError(varies ? "Enter about how much it usually is" : "Enter the amount, like 240 or 99.99");
    if (!nextDueOn) return setError("Pick the next due date");
    setError(null);
    start(async () => {
      const r = await saveSubscriptionAction(sub?.id ?? null, {
        name,
        kind,
        // Sending the same amount again would forget a price change: only send it when it changed.
        amountMinor: sub && amountMinor === sub.amountMinor ? undefined : amountMinor,
        currency,
        amountVaries: varies,
        cycle,
        nextDueOn,
        trialEndsOn: trialEndsOn || null,
        accountId: accountId || null,
        categoryId: categoryId || null,
        merchantMatch: merchantMatch.trim() || null,
      });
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
      {sub && <span className="t-body-m">Details</span>}
      <Field label="Name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} required autoFocus={!sub} placeholder="Netflix" />}</Field>
      <Segmented
        label="Type"
        value={kind}
        onChange={setKind}
        options={[
          { value: "subscription", label: "Subscription" },
          { value: "bill", label: "Bill" },
        ]}
      />
      <div className="field-row">
        <Field label={varies ? "About" : "Amount"}>{(id) => <Input id={id} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />}</Field>
        <Field label="Currency">
          {(id) => (
            <Select id={id} value={currency} onChange={(e) => setCurrency(e.target.value as Subscription["currency"])}>
              {currencies.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <div className="row-between">
        <div className="stack stack-2">
          <span className="t-label">The amount varies</span>
          <span className="t-caption muted">Electricity, water: any amount from the merchant counts, and becomes the next estimate.</span>
        </div>
        <Switch checked={varies} onChange={setVaries} label="The amount varies" />
      </div>
      <Segmented
        label="Cycle"
        value={cycle}
        onChange={setCycle}
        options={[
          { value: "monthly", label: "Monthly" },
          { value: "yearly", label: "Yearly" },
        ]}
      />
      <div className="field-row">
        <Field label="Next due">{(id) => <Input id={id} type="date" value={nextDueOn} onChange={(e) => setNextDueOn(e.target.value)} required />}</Field>
        <Field label="Free trial ends (optional)">{(id) => <Input id={id} type="date" value={trialEndsOn} onChange={(e) => setTrialEndsOn(e.target.value)} />}</Field>
      </div>
      <div className="field-row">
        <Field label="Paid from">
          {(id) => (
            <Select id={id} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              <option value="">Not set</option>
              {accounts
                .filter((a) => !a.archived || a.id === accountId)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
            </Select>
          )}
        </Field>
        <Field label="Category">
          {(id) => (
            <Select id={id} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">None</option>
              {categories
                .filter((c) => c.kind === "expense" && (!c.archived || c.id === categoryId))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </Select>
          )}
        </Field>
      </div>
      <Field label="Merchant in the bank SMS" hint="For example NETFLIX. A bank SMS with this merchant and the amount (±10%) marks it paid.">
        {(id) => <Input id={id} value={merchantMatch} onChange={(e) => setMerchantMatch(e.target.value)} placeholder="NETFLIX" />}
      </Field>
      {sub && (
        <div className="field">
          <span className="field__label">Logo</span>
          <div className="row">
            <LogoChip large square label={subscriptionChip(sub.name)} src={sub.logoUrl} />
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
                start(async () => {
                  const r = await uploadSubscriptionLogoAction(sub.id, form);
                  setError(r.ok ? null : r.error);
                });
              }}
            />
            <Button size="sm" onClick={() => fileRef.current?.click()} disabled={pending}>
              Upload PNG or SVG
            </Button>
          </div>
        </div>
      )}
      {error && <p className="form-error">{error}</p>}
      <div className="row-between">
        {sub ? (
          <Button
            variant="danger"
            disabled={pending}
            onClick={() =>
              confirm(`Delete ${sub.name} and its payment history? Its transactions stay in Money.`) &&
              start(async () => {
                const r = await deleteSubscriptionAction(sub.id);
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
          {pending ? "Saving…" : sub ? "Save changes" : "Add"}
        </Button>
      </div>
    </form>
  );
}
