"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import {
  formatWeekdayDay,
  fromLocalInput,
  reminderLinkLabel,
  reminderRepeats,
  reminderTone,
  reminderWhen,
  repeatLabel,
  toLocalInput,
  WEEKDAYS,
  type AutoReminder,
  type IsoDate,
  type Reminder,
  type ReminderLinkKind,
  type ReminderRepeat,
} from "@life/domain";
import { Button, Dot, Drawer, Empty, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { cx } from "@/lib/cx";
import { deleteReminderAction, saveReminderAction, setReminderDoneAction } from "./actions";

type Option = { id: string; label: string };
type Options = Record<ReminderLinkKind, Option[]>;

const REPEAT_LABEL: Record<ReminderRepeat, string> = { none: "Once", daily: "Daily", weekly: "Weekly", monthly: "Monthly", yearly: "Yearly" };
const LINK_KINDS: ReminderLinkKind[] = ["task", "project", "subscription", "course", "job"];

type Row =
  | { kind: "own"; at: string; r: Reminder }
  | { kind: "auto"; at: string; a: AutoReminder };

/** Your reminders and the bill and trial alerts made from Subscriptions, soonest first. */
export function RemindersView({
  reminders,
  done,
  automatic,
  today,
  tz,
  pushOn,
  options,
}: {
  reminders: Reminder[];
  done: Reminder[];
  automatic: AutoReminder[];
  today: IsoDate;
  tz: string;
  pushOn: boolean;
  options: Options;
}) {
  const [form, setForm] = useState<{ open: boolean; reminder?: Reminder; key: number }>({ open: false, key: 0 });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const open = (reminder?: Reminder) => setForm((s) => ({ open: true, reminder, key: s.key + 1 }));

  const rows: Row[] = [
    ...reminders.map((r) => ({ kind: "own" as const, at: r.dueAt, r })),
    ...automatic.map((a) => ({ kind: "auto" as const, at: fromLocalInput(`${a.on}T07:00`, tz), a })),
  ].sort((x, y) => x.at.localeCompare(y.at));

  function toggleDone(r: Reminder, value: boolean) {
    start(async () => {
      const res = await setReminderDoneAction(r.id, value);
      setError(res.ok ? null : res.error);
    });
  }

  return (
    <>
      <PageHeader
        kicker={pushOn ? "Sent as push notifications to your iPhone" : "Push notifications for reminders are off in Settings"}
        title="Reminders"
        actions={
          <Button variant="primary" icon="plus" onClick={() => open()}>
            Add reminder
          </Button>
        }
      />
      {error && (
        <p className="t-label c-coral" role="alert">
          {error}
        </p>
      )}
      <div className="table-wrap">
        {rows.length === 0 ? (
          <Empty>No reminders. Add one for a call, a study session or an invoice.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Reminder</th>
                <th>When</th>
                <th>Repeats</th>
                <th>Linked to</th>
                <th className="num" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) =>
                row.kind === "own" ? (
                  <tr key={row.r.id} className="is-clickable" onClick={() => open(row.r)}>
                    <td>
                      <span className="cell-main">
                        <Dot tone={reminderTone(row.r.linkedTo?.kind)} />
                        <button type="button" className="task-row__open" onClick={(e) => (e.stopPropagation(), open(row.r))}>
                          {row.r.title}
                        </button>
                      </span>
                    </td>
                    <td className={cx(row.r.dueAt < new Date().toISOString() && "c-coral")}>{reminderWhen(row.r.dueAt, today, tz)}</td>
                    <td>{repeatLabel(row.r.repeat, row.r.repeatDays)}</td>
                    <td>{row.r.linkedTo ? `${reminderLinkLabel[row.r.linkedTo.kind]}: ${row.r.linkedTo.label}` : "—"}</td>
                    <td className="num">
                      <Button size="sm" variant="ghost" disabled={pending} onClick={(e) => (e.stopPropagation(), toggleDone(row.r, true))}>
                        Done
                      </Button>
                    </td>
                  </tr>
                ) : (
                  <tr key={`${row.a.subscriptionId}-${row.a.on}-${row.a.kind}`}>
                    <td>
                      <span className="cell-main">
                        <Dot tone={reminderTone(row.a.kind)} />
                        <Link href="/subscriptions">{row.a.title}</Link>
                      </span>
                    </td>
                    <td>{formatWeekdayDay(row.a.on, today)}</td>
                    <td>{row.a.kind === "bill" ? "Each due date, 3 days before" : "Once, 3 days before"}</td>
                    <td>{row.a.detail}</td>
                    <td className="num t-label muted">Automatic</td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        )}
      </div>
      <span className="t-label muted">Bill and trial reminders are created automatically from Subscriptions and bills. One-time reminders are done once sent.</span>

      {done.length > 0 && (
        <section className="section" aria-labelledby="done">
          <div className="section-header">
            <h2 className="section-header__title" id="done">
              Sent and done
            </h2>
          </div>
          <div className="panel panel--list">
            {done.map((r) => (
              <div key={r.id} className="list-row">
                <span className="list-row__label">{r.title}</span>
                <span className="t-label muted">{reminderWhen(r.lastSentAt ?? r.dueAt, today, tz)}</span>
                <Button size="sm" variant="ghost" disabled={pending} onClick={() => open(r)}>
                  Set again
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}

      <Drawer open={form.open} onClose={() => setForm((s) => ({ ...s, open: false }))} title={form.reminder ? "Edit reminder" : "Add reminder"}>
        <ReminderForm key={form.key} reminder={form.reminder} today={today} tz={tz} options={options} onDone={() => setForm((s) => ({ ...s, open: false }))} />
      </Drawer>
    </>
  );
}

function ReminderForm({ reminder, today, tz, options, onDone }: { reminder?: Reminder; today: IsoDate; tz: string; options: Options; onDone: () => void }) {
  const local = reminder ? toLocalInput(reminder.dueAt, tz) : `${today}T09:00`;
  const [title, setTitle] = useState(reminder?.title ?? "");
  const [notes, setNotes] = useState(reminder?.notes ?? "");
  const [day, setDay] = useState(reminder?.done ? today : local.slice(0, 10));
  const [time, setTime] = useState(local.slice(11, 16));
  const [repeat, setRepeat] = useState<ReminderRepeat>(reminder?.repeat ?? "none");
  const [days, setDays] = useState<number[]>(reminder?.repeatDays ?? []);
  const [linkKind, setLinkKind] = useState<ReminderLinkKind | "">(reminder?.linkedTo?.kind ?? "");
  const [linkId, setLinkId] = useState(reminder?.linkedTo?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    const link = Object.fromEntries(LINK_KINDS.map((k) => [`${k}Id`, linkKind === k && linkId ? linkId : null]));
    start(async () => {
      const r = await saveReminderAction(reminder?.id ?? null, {
        title,
        notes: notes.trim() || null,
        dueAt: fromLocalInput(`${day}T${time}`, tz),
        repeat,
        repeatDays: repeat === "weekly" && days.length ? [...days].sort() : null,
        ...link,
        ...(reminder ? { done: false } : {}),
      });
      if (r.ok) onDone();
      else setError(r.error);
    });
  }

  function remove() {
    if (!reminder || !confirm(`Delete “${reminder.title}”?`)) return;
    start(async () => {
      const r = await deleteReminderAction(reminder.id);
      if (r.ok) onDone();
      else setError(r.error);
    });
  }

  const items = linkKind ? options[linkKind] : [];
  return (
    <form className="stack stack-16" onSubmit={submit}>
      <Field label="Reminder">{(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} autoFocus placeholder="Call with Silver Screen client" />}</Field>
      <div className="field-row">
        <Field label="Day">{(id) => <Input id={id} type="date" value={day} onChange={(e) => setDay(e.target.value)} required />}</Field>
        <Field label="Time">{(id) => <Input id={id} type="time" value={time} onChange={(e) => setTime(e.target.value)} required />}</Field>
      </div>
      <Field label="Repeats" hint={repeat === "weekly" ? (days.length ? repeatLabel("weekly", days) : `Every ${WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]}`) : undefined}>
        {(id) => (
          <Select id={id} value={repeat} onChange={(e) => setRepeat(e.target.value as ReminderRepeat)}>
            {reminderRepeats.map((r) => (
              <option key={r} value={r}>
                {REPEAT_LABEL[r]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {repeat === "weekly" && (
        <div className="chips" role="group" aria-label="On these days">
          {WEEKDAYS.map((d, i) => {
            const on = days.includes(i);
            return (
              <button key={d} type="button" aria-pressed={on} className={cx("chip", on && "chip--active")} onClick={() => setDays(on ? days.filter((x) => x !== i) : [...days, i])}>
                {d.slice(0, 3)}
              </button>
            );
          })}
        </div>
      )}
      <div className="field-row">
        <Field label="Linked to">
          {(id) => (
            <Select
              id={id}
              value={linkKind}
              onChange={(e) => {
                setLinkKind(e.target.value as ReminderLinkKind | "");
                setLinkId("");
              }}
            >
              <option value="">Nothing</option>
              {LINK_KINDS.map((k) => (
                <option key={k} value={k} disabled={!options[k].length}>
                  {reminderLinkLabel[k]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {linkKind && (
          <Field label={reminderLinkLabel[linkKind]}>
            {(id) => (
              <Select id={id} value={linkId} onChange={(e) => setLinkId(e.target.value)} required>
                <option value="">Choose…</option>
                {items.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
      </div>
      <Field label="Notes (shown in the notification)">{(id) => <Textarea id={id} value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={2000} />}</Field>
      {error && (
        <p className="t-label c-coral" role="alert">
          {error}
        </p>
      )}
      <div className="row-between">
        {reminder ? (
          <Button variant="danger" onClick={remove} disabled={pending}>
            Delete
          </Button>
        ) : (
          <span />
        )}
        <Button variant="primary" type="submit" disabled={pending}>
          {pending ? "Saving…" : reminder ? "Save" : "Add reminder"}
        </Button>
      </div>
    </form>
  );
}
