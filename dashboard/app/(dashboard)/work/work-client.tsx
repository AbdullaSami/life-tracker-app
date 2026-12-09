"use client";

import { useState, useTransition, type FormEvent } from "react";
import {
  addMonths,
  formatMonth,
  formatWeekdayDay,
  jobKinds,
  scheduleLabel,
  weekday,
  WEEKDAYS,
  workDayStatuses,
  workDayStatusLabel,
  type IsoDate,
  type Job,
  type JobKind,
  type WorkDayStatus,
  type WorkJobMonth,
  type WorkMonth,
} from "@life/domain";
import { Button, CalendarMonth, Drawer, Empty, Field, Input, Legend, PageHeader, ProgressBar, Segmented, Select, Switch } from "@/components/ui";
import { cx } from "@/lib/cx";
import { useSetParams } from "../money/toolbar";
import { saveJobAction, setWorkDayAction } from "./actions";

const LEGEND = [
  { label: "Worked", color: "var(--color-nile-tint)" },
  { label: "Leave", color: "var(--color-brass-tint)" },
  { label: "Holiday", color: "var(--color-lapis-tint)" },
  { label: "Off", color: "var(--color-line)" },
];

/** Work days: one job's month on a large calendar, every job's month in the side panel, and the weekly schedules. */
export function WorkView({ month, jobId, allJobs, title }: { month: WorkMonth; jobId: string | null; allJobs: Job[]; title: string }) {
  const setParams = useSetParams();
  const [day, setDay] = useState<{ open: boolean; date?: IsoDate; key: number }>({ open: false, key: 0 });
  const [jobs, setJobs] = useState<{ open: boolean; key: number }>({ open: false, key: 0 });
  const current = month.jobs.find((j) => j.job.id === jobId) ?? null;
  const months = Array.from({ length: 15 }, (_, i) => addMonths(month.today.slice(0, 8) + "01", 2 - i));
  if (!months.includes(month.month)) months.push(month.month);

  return (
    <>
      <PageHeader
        kicker={title}
        title="Work days"
        actions={
          <>
            <Select aria-label="Month" value={month.month} onChange={(e) => setParams({ month: e.target.value.slice(0, 7) })}>
              {months.map((m) => (
                <option key={m} value={m}>
                  {formatMonth(m)}
                </option>
              ))}
            </Select>
            <Button onClick={() => setJobs((s) => ({ open: true, key: s.key + 1 }))}>Edit schedules</Button>
          </>
        }
      />

      {month.jobs.length === 0 ? (
        <div className="panel">
          <Empty>No jobs yet. Add one in Edit schedules.</Empty>
        </div>
      ) : (
        <div className="grid-main-side">
          <section className="panel panel--padded" aria-label="Calendar">
            <div className="chips" role="radiogroup" aria-label="Job">
              {month.jobs.map((j) => (
                <button
                  key={j.job.id}
                  type="button"
                  role="radio"
                  aria-checked={j.job.id === jobId}
                  className={cx("chip", j.job.id === jobId && "chip--active")}
                  onClick={() => setParams({ job: j.job.id })}
                >
                  {j.job.name}
                </button>
              ))}
            </div>
            {current && (
              <CalendarMonth
                large
                month={month.month}
                today={month.today}
                states={current.days}
                titles={Object.fromEntries(Object.entries(current.days).map(([d, s]) => [d, [workDayStatusLabel[s], current.notes[d]].filter(Boolean).join(": ")]))}
                renderDay={(d) => (current.notes[d] ? <span className="cal__note">{current.notes[d]}</span> : null)}
                label={`${current.job.name}, ${title}. Pick a day to mark it.`}
                onPickDay={(date) => setDay((s) => ({ open: true, date, key: s.key + 1 }))}
              />
            )}
            <Legend items={LEGEND} />
            <span className="t-label muted">Click a day to mark it worked, off, leave or holiday. Days on the schedule count as worked unless you mark them.</span>
          </section>

          <div className="stack stack-24">
            <section className="section" aria-labelledby="per-job">
              <div className="section-header">
                <h2 className="section-header__title" id="per-job">
                  {month.month.slice(0, 7) === month.today.slice(0, 7) ? "This month per job" : `${formatMonth(month.month)} per job`}
                </h2>
              </div>
              <div className="panel panel--padded stack stack-12">
                {month.jobs.map((j) => (
                  <div key={j.job.id} className="stack stack-8">
                    <div className="row-between">
                      <span className="t-body-m">{j.job.name}</span>
                      <span className="t-figure muted">{j.summary}</span>
                    </div>
                    {j.planned > 0 && j.job.schedule?.days.length ? <ProgressBar share={(j.worked / j.planned) * 100} label={`${j.job.name}: ${j.summary}`} /> : null}
                  </div>
                ))}
              </div>
            </section>
            <section className="section" aria-labelledby="schedules">
              <div className="section-header">
                <h2 className="section-header__title" id="schedules">
                  Schedules
                </h2>
                <button type="button" className="section-header__action" onClick={() => setJobs((s) => ({ open: true, key: s.key + 1 }))}>
                  Edit
                </button>
              </div>
              <div className="panel panel--list">
                {month.jobs.map((j) => (
                  <div key={j.job.id} className="list-row">
                    <span className="list-row__label">{j.job.name}</span>
                    <span className="t-label muted">{scheduleLabel(j.job.schedule)}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      <Drawer open={day.open && !!current} onClose={() => setDay((s) => ({ ...s, open: false }))} title={day.date ? `${formatWeekdayDay(day.date, month.today)} · ${current?.job.name ?? ""}` : "Day"}>
        {current && day.date && <DayForm key={day.key} job={current} date={day.date} today={month.today} onDone={() => setDay((s) => ({ ...s, open: false }))} />}
      </Drawer>
      <Drawer open={jobs.open} onClose={() => setJobs((s) => ({ ...s, open: false }))} title="Jobs and schedules">
        <JobsEditor key={jobs.key} jobs={allJobs} />
      </Drawer>
    </>
  );
}

function DayForm({ job, date, today, onDone }: { job: WorkJobMonth; date: IsoDate; today: IsoDate; onDone: () => void }) {
  const marked = job.marked.includes(date);
  const scheduled = !!job.job.schedule?.days.includes(weekday(date));
  const [status, setStatus] = useState<WorkDayStatus | "schedule">(marked ? job.days[date]! : "schedule");
  const [note, setNote] = useState(job.notes[date] ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const follows = scheduled ? (date <= today ? "worked, by the schedule" : "a work day, by the schedule") : "off, by the schedule";

  function submit(e: FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await setWorkDayAction(date, { jobId: job.job.id, status: status === "schedule" ? null : status, note: note.trim() || null });
      if (r.ok) onDone();
      else setError(r.error);
    });
  }

  return (
    <form className="stack stack-16" onSubmit={submit}>
      <fieldset className="stack stack-8" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="field__label">This day was</legend>
        {[...workDayStatuses, "schedule" as const].map((s) => (
          <label key={s} className="row" style={{ gap: 8, cursor: "pointer" }}>
            <input type="radio" name="status" value={s} checked={status === s} onChange={() => setStatus(s)} />
            <span className="t-body">{s === "schedule" ? `As scheduled (${follows})` : workDayStatusLabel[s]}</span>
          </label>
        ))}
      </fieldset>
      <Field label="Note (optional)" hint={job.job.kind === "freelance" ? "What it was for: it shows in the monthly summary." : undefined}>
        {(id) => <Input id={id} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder={job.job.kind === "freelance" ? "Silver Screen" : "Eid holiday"} disabled={status === "schedule"} />}
      </Field>
      {error && (
        <p className="t-label c-coral" role="alert">
          {error}
        </p>
      )}
      <div className="row-between">
        <span />
        <Button variant="primary" type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}

/** Every job: name, kind, weekly days and hours; add one or stop tracking one. */
function JobsEditor({ jobs }: { jobs: Job[] }) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="stack stack-24">
      {jobs.map((j) => (
        <JobForm key={j.id} job={j} />
      ))}
      {adding ? (
        <JobForm onSaved={() => setAdding(false)} />
      ) : (
        <Button icon="plus" onClick={() => setAdding(true)}>
          Add job
        </Button>
      )}
    </div>
  );
}

function JobForm({ job, onSaved }: { job?: Job; onSaved?: () => void }) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  /** Any edit hides the last "Saved". */
  const edited = <T,>(set: (v: T) => void) => (v: T) => {
    setMessage(null);
    set(v);
  };
  const [name, setNameRaw] = useState(job?.name ?? "");
  const [kind, setKindRaw] = useState<JobKind>(job?.kind ?? "employment");
  const [days, setDaysRaw] = useState<number[]>(job?.schedule?.days ?? (job ? [] : [0, 1, 2, 3, 4]));
  const [start, setStartRaw] = useState(job?.schedule?.start ?? "09:00");
  const [end, setEndRaw] = useState(job?.schedule?.end ?? "17:00");
  const [active, setActiveRaw] = useState(job?.active ?? true);
  const [setName, setKind, setDays, setStart, setEnd, setActive] = [edited(setNameRaw), edited(setKindRaw), edited(setDaysRaw), edited(setStartRaw), edited(setEndRaw), edited(setActiveRaw)];
  const [pending, startTransition] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    const schedule = days.length ? { days: [...days].sort(), start, end } : null;
    startTransition(async () => {
      const r = await saveJobAction(job?.id ?? null, job ? { name, kind, schedule, active } : { name, kind, schedule });
      setMessage(r.ok ? { ok: true, text: "Saved" } : { ok: false, text: r.error });
      if (r.ok) onSaved?.();
    });
  }

  return (
    <form className="panel panel--padded stack stack-12" onSubmit={submit} aria-label={job ? job.name : "New job"} style={{ background: "var(--color-bg)" }}>
      <div className="field-row">
        <Field label="Name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} placeholder="Splendid Ads" />}</Field>
        <Field label="Kind">{() => <Segmented label="Kind" value={kind} onChange={setKind} options={jobKinds.map((k) => ({ value: k, label: k === "employment" ? "Job" : "Freelance" }))} />}</Field>
      </div>
      <Field label="Work days">
        {() => (
          <div className="chips" role="group" aria-label="Work days">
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
      </Field>
      {days.length > 0 && (
        <div className="field-row">
          <Field label="From">{(id) => <Input id={id} type="time" value={start} onChange={(e) => setStart(e.target.value)} required />}</Field>
          <Field label="To">{(id) => <Input id={id} type="time" value={end} onChange={(e) => setEnd(e.target.value)} required />}</Field>
        </div>
      )}
      <span className="t-label muted">{scheduleLabel(days.length ? { days, start, end } : null)}</span>
      <div className="row-between">
        {job ? (
          <span className="row" style={{ gap: 8 }}>
            <Switch checked={active} onChange={setActive} label={`Track ${job.name}`} />
            <span className="t-label muted">{active ? "Tracking this job" : "Stopped (its days stay)"}</span>
          </span>
        ) : (
          <span />
        )}
        <div className="row">
          {message && (
            <span className={cx("t-label", message.ok ? "c-nile" : "c-coral")} role="status">
              {message.text}
            </span>
          )}
          <Button variant="primary" size="sm" type="submit" disabled={pending}>
            {pending ? "Saving…" : job ? "Save" : "Add job"}
          </Button>
        </div>
      </div>
    </form>
  );
}
