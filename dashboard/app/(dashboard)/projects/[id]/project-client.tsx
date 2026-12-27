"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { formatMoney, parseAmountToMinor, projectAreaLabel, projectStatusLabel, taskMeta, type Collection, type IsoDate, type Milestone, type Project, type ProjectOrderKind, type Task, type Transaction } from "@life/domain";
import { Badge, Button, Drawer, Empty, Field, Input, PageHeader, Select, SortHandle, StatTile, Stats, TaskRow, Textarea, useSortable } from "@/components/ui";
import type { AccountOption } from "@/lib/money/accounts";
import { collectAction, deleteCollectionAction, deleteMilestoneAction, reorderAction, saveCollectionAction, saveInvoiceSettingsAction, saveMilestoneAction, shareProjectAction, unshareProjectAction } from "../actions";
import { saveTaskAction } from "../../tasks/actions";
import { TaskForm } from "../../tasks/tasks-client";

/** One project: what it pays and costs, its milestones, the payments to collect, and its tasks. */
export function ProjectView({
  project,
  milestones,
  collections,
  tasks,
  accounts,
  expenses,
  today,
  tz,
  invoiceName,
  invoiceDetails,
  invoicePaymentLink,
}: {
  project: Project;
  milestones: Milestone[];
  collections: Collection[];
  tasks: Task[];
  accounts: AccountOption[];
  expenses: Transaction[];
  today: IsoDate;
  tz: string;
  invoiceName: string | null;
  invoiceDetails: string | null;
  invoicePaymentLink: string | null;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [milestoneForm, setMilestoneForm] = useState<{ open: boolean; key: number; milestone?: Milestone }>({ open: false, key: 0 });
  const [paymentForm, setPaymentForm] = useState<{ open: boolean; key: number; payment?: Collection }>({ open: false, key: 0 });
  const [taskForm, setTaskForm] = useState<{ open: boolean; key: number; task?: Task }>({ open: false, key: 0 });
  const [collecting, setCollecting] = useState<Collection | null>(null);
  const cur = project.currency;
  const money = (n: number) => formatMoney(n, cur);
  const accountName = (id: string | null) => accounts.find((a) => a.id === id)?.label ?? null;
  const milestoneName = (id: string | null) => milestones.find((m) => m.id === id)?.title ?? null;

  const run = (fn: () => Promise<{ ok: boolean } & { error?: string }>) =>
    start(async () => {
      const r = await fn();
      setError(r.ok ? null : (r.error ?? "Could not save"));
    });

  /** Your drag and drop order: saved for the project, and the invoice lists payments and milestones in it. */
  const saveOrder = (kind: ProjectOrderKind) => (ids: string[]) =>
    new Promise<boolean>((resolve) =>
      start(async () => {
        const r = await reorderAction(project.id, { kind, ids });
        setError(r.ok ? null : r.error);
        resolve(r.ok);
      }),
    );
  const titleOf = <T extends { id: string; title: string }>(list: T[]) => (id: string) => list.find((x) => x.id === id)?.title ?? "item";
  const inOrder = <T extends { id: string }>(list: T[], order: string[]) => {
    const byId = new Map(list.map((x) => [x.id, x]));
    return order.flatMap((id) => byId.get(id) ?? []);
  };
  const milestoneSort = useSortable(milestones.map((m) => m.id), saveOrder("milestones"), titleOf(milestones));
  const paymentSort = useSortable(collections.map((c) => c.id), saveOrder("collections"), titleOf(collections));
  const taskSort = useSortable(tasks.map((t) => t.id), saveOrder("tasks"), titleOf(tasks));

  /** Sum of payments, per currency: "45,000 EGP" or "30,000 EGP + 500 USD" */
  const totals = (list: Collection[]) => {
    const by = new Map<string, number>();
    for (const c of list) by.set(c.currency, (by.get(c.currency) ?? 0) + c.amountMinor);
    return by.size ? [...by].map(([cur, n]) => formatMoney(n, cur as Project["currency"])).join(" + ") : formatMoney(0, cur);
  };
  const [copied, setCopied] = useState(false);
  const [name, setName] = useState(invoiceName ?? "");
  const [details, setDetails] = useState(invoiceDetails ?? "");
  const [payLink, setPayLink] = useState(invoicePaymentLink ?? "");
  const linkOf = (token: string) => `${window.location.origin}/p/${token}`;

  /** The invoice lives behind the client link: turn the link on if it is off, then open it. */
  function openInvoice() {
    if (!name.trim()) return setError("Add your name under Client link and invoice first: it goes on the invoice.");
    start(async () => {
      let token = project.shareToken;
      if (!token) {
        const r = await shareProjectAction(project.id);
        if (!r.ok) return setError(r.error);
        token = r.data.shareToken;
      }
      setError(null);
      if (token) window.open(`/p/${token}/invoice`, "_blank");
    });
  }

  async function copyLink() {
    if (!project.shareToken) return;
    await navigator.clipboard.writeText(linkOf(project.shareToken));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const outstanding = Math.max(0, (project.incomeMinor ?? project.plannedMinor) - project.collectedMinor);
  const left = project.budgetMinor === null ? null : project.budgetMinor - project.spentMinor;

  return (
    <>
      <PageHeader
        title={project.name}
        kicker={`${projectAreaLabel[project.area]} · ${projectStatusLabel[project.status]}${project.dueOn ? ` · due ${project.dueOn}` : ""}`}
        actions={
          <>
            <Link className="btn" href={`/tasks?scope=projects&project=${project.id}`}>
              Edit project
            </Link>
            <Button onClick={openInvoice} disabled={pending}>
              Invoice
            </Button>
            <Button onClick={() => setMilestoneForm((s) => ({ open: true, key: s.key + 1 }))}>Add milestone</Button>
            <Button variant="primary" icon="plus" onClick={() => setPaymentForm((s) => ({ open: true, key: s.key + 1 }))}>
              Add payment
            </Button>
          </>
        }
      />

      <Stats>
        <StatTile label="Income" value={project.incomeMinor ? money(project.incomeMinor) : "Not set"} />
        <StatTile label="Collected" value={money(project.collectedMinor)} />
        <StatTile label="Still to collect" value={money(outstanding)} />
        <StatTile label="Budget" value={project.budgetMinor ? money(project.budgetMinor) : "Not set"} />
        <StatTile label="Spent" value={money(project.spentMinor)} />
        <StatTile label="Left of budget" value={left === null ? "—" : money(left)} />
      </Stats>

      {error && (
        <p className="t-label c-coral" role="alert">
          {error}
        </p>
      )}

      <section className="section" aria-labelledby="client-link">
        <div className="section-header">
          <h2 className="section-header__title" id="client-link">
            Client link and invoice
          </h2>
        </div>
        <div className="panel panel--padded stack stack-16">
          <p className="t-label muted">
            The client sees this project&apos;s tasks (To do, Doing, Done this week), the milestones and payments that are done, and the invoice. Never your notes, phone numbers, budget or accounts.
          </p>
          <div className="field-row">
            <Field label="Your name on the invoice">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />}</Field>
            <Field label="How to pay you" hint="Bank, IBAN, notes: printed on the invoice">
              {(id) => <Textarea id={id} value={details} onChange={(e) => setDetails(e.target.value)} rows={3} maxLength={1000} />}
            </Field>
          </div>
          <Field label="Payment link" hint="An InstaPay link or a payment page, starting with https://. It is a clickable link and a Pay now button on the invoice, and a Pay now button on the project page.">
            {(id) => <Input id={id} type="url" inputMode="url" value={payLink} onChange={(e) => setPayLink(e.target.value)} placeholder="https://ipn.eg/S/…" maxLength={500} />}
          </Field>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <Button disabled={pending} onClick={() => run(() => saveInvoiceSettingsAction(name, details, payLink))}>
              Save name and details
            </Button>
            {project.shareToken ? (
              <>
                <Button onClick={copyLink}>{copied ? "Copied" : "Copy client link"}</Button>
                <a className="btn" href={`/p/${project.shareToken}`} target="_blank" rel="noreferrer">
                  Open client view
                </a>
                <Button disabled={pending} onClick={() => confirm("Make a new link? The old one stops working.") && run(() => shareProjectAction(project.id))}>
                  New link
                </Button>
                <Button variant="danger" disabled={pending} onClick={() => confirm("Stop sharing? The link stops working.") && run(() => unshareProjectAction(project.id))}>
                  Stop sharing
                </Button>
              </>
            ) : (
              <Button disabled={pending} onClick={() => run(() => shareProjectAction(project.id))}>
                Create client link
              </Button>
            )}
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="milestones">
        <div className="section-header">
          <h2 className="section-header__title" id="milestones">
            Milestones
          </h2>
          <span className="t-label muted">
            {project.milestonesDone}/{project.milestoneCount} done
          </span>
        </div>
        <div className="panel panel--list">
          {milestones.length === 0 ? (
            <Empty>No milestones yet. Add the stages you will deliver.</Empty>
          ) : (
            inOrder(milestones, milestoneSort.order).map((m) => (
              <div key={m.id} {...milestoneSort.item(m.id)}>
              <TaskRow
                handle={milestones.length > 1 ? <SortHandle {...milestoneSort.handle(m.id)} /> : undefined}
                title={m.title}
                meta={[m.dueOn ? `due ${m.dueOn}` : "", collections.filter((c) => c.milestoneId === m.id).map((c) => `${c.title} ${money(c.amountMinor)}`).join(", ")].filter(Boolean).join(" · ")}
                done={m.done}
                overdue={!m.done && !!m.dueOn && m.dueOn < today}
                onToggle={(done) => run(() => saveMilestoneAction(project.id, m.id, { done }))}
                onOpen={() => setMilestoneForm((s) => ({ open: true, key: s.key + 1, milestone: m }))}
                badge={
                  <Button size="sm" variant="ghost" onClick={() => confirm(`Delete the milestone “${m.title}”? Its tasks and payments stay.`) && run(() => deleteMilestoneAction(m.id))} disabled={pending}>
                    Delete
                  </Button>
                }
              />
              </div>
            ))
          )}
          {milestoneSort.announcer}
        </div>
      </section>

      <section className="section" aria-labelledby="payments">
        <div className="section-header">
          <h2 className="section-header__title" id="payments">
            Payments
          </h2>
          <span className="t-label muted">{collections.filter((c) => c.transactionId).length}/{collections.length} collected</span>
        </div>
        <div className="table-wrap">
          {collections.length === 0 ? (
            <Empty>No payments planned. Add what you expect to be paid, and when.</Empty>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Payment</th>
                  <th>Milestone</th>
                  <th>Due</th>
                  <th>Lands in</th>
                  <th className="num">Amount</th>
                  <th className="num" />
                </tr>
              </thead>
              <tbody>
                {inOrder(collections, paymentSort.order).map((c) => (
                  <tr key={c.id} {...paymentSort.item(c.id)}>
                    <td>
                      <span className="cell-main" style={{ gap: 8 }}>
                        {collections.length > 1 ? <SortHandle {...paymentSort.handle(c.id)} /> : null}
                        <button type="button" className="task-row__title task-row__open" onClick={() => setPaymentForm((s) => ({ open: true, key: s.key + 1, payment: c }))}>
                          {c.title}
                        </button>
                      </span>
                    </td>
                    <td>{milestoneName(c.milestoneId) ?? "—"}</td>
                    <td>{c.dueOn ?? "—"}</td>
                    <td>{accountName(c.accountId) ?? "Choose when it arrives"}</td>
                    <td className="num">{money(c.amountMinor)}</td>
                    <td className="num">
                      {c.transactionId ? (
                        <Badge tone="nile">Collected</Badge>
                      ) : (
                        <>
                          {c.dueOn && c.dueOn < today ? <Badge tone="coral">Overdue</Badge> : null}{" "}
                          <Button size="sm" variant="primary" onClick={() => setCollecting(c)}>
                            Collect
                          </Button>{" "}
                          <Button size="sm" variant="ghost" onClick={() => confirm(`Delete the payment “${c.title}”?`) && run(() => deleteCollectionAction(c.id))} disabled={pending}>
                            Delete
                          </Button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={4}>
                    <strong>Total expected</strong>
                    <div className="t-label muted">
                      {totals(collections.filter((c) => c.transactionId))} collected · {totals(collections.filter((c) => !c.transactionId))} to collect
                    </div>
                  </td>
                  <td className="num">
                    <strong>{totals(collections)}</strong>
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          )}
          {paymentSort.announcer}
        </div>
        <p className="t-label muted">Drag the handle to put payments in your order: the invoice lists them the same way. Money that arrives by bank message: open it under Money and choose “Project payment” to mark it collected.</p>
      </section>

      <section className="section" aria-labelledby="tasks">
        <div className="section-header">
          <h2 className="section-header__title" id="tasks">
            Tasks
          </h2>
          <Link className="t-label" href={`/tasks?scope=projects&project=${project.id}`}>
            Open in Tasks
          </Link>
        </div>
        <div className="panel panel--list">
          {tasks.length === 0 ? (
            <Empty>No tasks on this project.</Empty>
          ) : (
            inOrder(tasks, taskSort.order).map((t) => (
              <div key={t.id} {...taskSort.item(t.id)}>
              <TaskRow
                handle={tasks.length > 1 ? <SortHandle {...taskSort.handle(t.id)} /> : undefined}
                title={t.title}
                meta={[taskMeta(t, milestoneName(t.milestoneId), today, tz)].join("")}
                done={t.status === "done"}
                onToggle={(done) => run(() => saveTaskAction(t.id, { status: done ? "done" : "todo" }))}
                onOpen={() => setTaskForm((s) => ({ open: true, key: s.key + 1, task: t }))}
                phone={t.ctaPhone}
                phoneLabel={t.ctaLabel}
              />
              </div>
            ))
          )}
          {taskSort.announcer}
        </div>
      </section>

      {expenses.length > 0 && (
        <section className="section" aria-labelledby="expenses">
          <div className="section-header">
            <h2 className="section-header__title" id="expenses">
              Expenses
            </h2>
          </div>
          <div className="panel panel--list">
            {expenses.map((x) => (
              <div key={x.id} className="list-row">
                <div className="list-row__label stack stack-2">
                  <span className="t-body">{x.merchant ?? x.note ?? "Expense"}</span>
                  <span className="t-label muted">{accountName(x.accountId) ?? ""}</span>
                </div>
                <span className="t-figure">{formatMoney(x.amountMinor, x.currency)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <Drawer open={milestoneForm.open} onClose={() => setMilestoneForm((s) => ({ ...s, open: false }))} title={milestoneForm.milestone ? "Edit milestone" : "Add milestone"}>
        <MilestoneForm key={milestoneForm.key} projectId={project.id} milestone={milestoneForm.milestone} onDone={() => setMilestoneForm((s) => ({ ...s, open: false }))} />
      </Drawer>
      <Drawer open={paymentForm.open} onClose={() => setPaymentForm((s) => ({ ...s, open: false }))} title={paymentForm.payment ? "Edit payment" : "Add payment"}>
        <PaymentForm key={paymentForm.key} project={project} payment={paymentForm.payment} milestones={milestones} accounts={accounts} onDone={() => setPaymentForm((s) => ({ ...s, open: false }))} />
      </Drawer>
      <Drawer open={taskForm.open} onClose={() => setTaskForm((s) => ({ ...s, open: false }))} title="Edit task">
        <TaskForm
          key={taskForm.key}
          task={taskForm.task}
          projects={[project]}
          milestones={milestones.filter((m) => !m.done || m.id === taskForm.task?.milestoneId)}
          defaultProject={project.id}
          ctx={{ today, tz, projectName: (id) => (id === project.id ? project.name : null) }}
          onDone={() => setTaskForm((s) => ({ ...s, open: false }))}
        />
      </Drawer>
      <Drawer open={!!collecting} onClose={() => setCollecting(null)} title={collecting ? `Collect ${collecting.title}` : "Collect"}>
        {collecting && <CollectForm key={collecting.id} collection={collecting} accounts={accounts} onDone={() => setCollecting(null)} />}
      </Drawer>
    </>
  );
}

function MilestoneForm({ projectId, milestone, onDone }: { projectId: string; milestone?: Milestone; onDone: () => void }) {
  const [title, setTitle] = useState(milestone?.title ?? "");
  const [dueOn, setDueOn] = useState(milestone?.dueOn ?? "");
  const [notes, setNotes] = useState(milestone?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  function submit(e: FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await saveMilestoneAction(projectId, milestone?.id ?? null, { title, dueOn: dueOn || null, notes: notes.trim() || null });
      if (r.ok) onDone();
      else setError(r.error);
    });
  }
  return (
    <form className="stack stack-16" onSubmit={submit}>
      <Field label="Milestone">{(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} autoFocus placeholder="Design approved" />}</Field>
      <Field label="Due (optional)">{(id) => <Input id={id} type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} />}</Field>
      <Field label="Notes (optional)">{(id) => <Textarea id={id} value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />}</Field>
      {error && <p className="t-label c-coral" role="alert">{error}</p>}
      <div className="row-between">
        <span />
        <Button variant="primary" type="submit" disabled={pending}>
          {pending ? "Saving…" : milestone ? "Save" : "Add milestone"}
        </Button>
      </div>
    </form>
  );
}

function PaymentForm({ project, payment, milestones, accounts, onDone }: { project: Project; payment?: Collection; milestones: Milestone[]; accounts: AccountOption[]; onDone: () => void }) {
  const collected = !!payment?.transactionId;
  const [title, setTitle] = useState(payment?.title ?? "");
  const [amount, setAmount] = useState(payment ? String(payment.amountMinor / 100) : "");
  const [dueOn, setDueOn] = useState(payment?.dueOn ?? "");
  const [milestoneId, setMilestoneId] = useState(payment?.milestoneId ?? "");
  const [accountId, setAccountId] = useState(payment?.accountId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  function submit(e: FormEvent) {
    e.preventDefault();
    const amountMinor = parseAmountToMinor(amount);
    if (!amountMinor) return setError("Enter an amount, like 15000");
    start(async () => {
      const labels = { title, dueOn: dueOn || null, milestoneId: milestoneId || null };
      const r = await saveCollectionAction(project.id, payment?.id ?? null, payment && collected ? labels : { ...labels, amountMinor, currency: project.currency, accountId: accountId || null });
      if (r.ok) onDone();
      else setError(r.error);
    });
  }
  return (
    <form className="stack stack-16" onSubmit={submit}>
      <Field label="Payment">{(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} autoFocus placeholder="First half" />}</Field>
      <div className="field-row">
        <Field label={`Amount (${project.currency})`} hint={collected ? "Collected: change it on the transaction" : undefined}>{(id) => <Input id={id} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required placeholder="15000" disabled={collected} />}</Field>
        <Field label="Due (optional)">{(id) => <Input id={id} type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} />}</Field>
      </div>
      <Field label="Milestone (optional)">
        {(id) => (
          <Select id={id} value={milestoneId} onChange={(e) => setMilestoneId(e.target.value)}>
            <option value="">Not tied to a milestone</option>
            {milestones.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Lands in" hint="You can change it when the money arrives">
        {(id) => (
          <Select id={id} value={accountId} onChange={(e) => setAccountId(e.target.value)} disabled={collected}>
            <option value="">Choose when it arrives</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {error && <p className="t-label c-coral" role="alert">{error}</p>}
      <div className="row-between">
        <span />
        <Button variant="primary" type="submit" disabled={pending}>
          {pending ? "Saving…" : payment ? "Save" : "Add payment"}
        </Button>
      </div>
    </form>
  );
}

function CollectForm({ collection, accounts, onDone }: { collection: Collection; accounts: AccountOption[]; onDone: () => void }) {
  const [accountId, setAccountId] = useState(collection.accountId ?? "");
  const [amount, setAmount] = useState(String(collection.amountMinor / 100));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  function submit(e: FormEvent) {
    e.preventDefault();
    const amountMinor = parseAmountToMinor(amount);
    if (!accountId) return setError("Pick the account the money landed in");
    if (!amountMinor) return setError("Enter the amount you received");
    start(async () => {
      const r = await collectAction(collection.id, { accountId, amountMinor });
      if (r.ok) onDone();
      else setError(r.error);
    });
  }
  return (
    <form className="stack stack-16" onSubmit={submit}>
      <Field label={`Amount received (${collection.currency})`}>{(id) => <Input id={id} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />}</Field>
      <Field label="Landed in">
        {(id) => (
          <Select id={id} value={accountId} onChange={(e) => setAccountId(e.target.value)} required>
            <option value="">Choose an account</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <p className="t-label muted">This adds the money to that account as income and ticks the payment off.</p>
      {error && <p className="t-label c-coral" role="alert">{error}</p>}
      <div className="row-between">
        <span />
        <Button variant="primary" type="submit" disabled={pending}>
          {pending ? "Saving…" : "Mark collected"}
        </Button>
      </div>
    </form>
  );
}
