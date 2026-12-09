"use client";

import { createContext, use, useEffect, useOptimistic, useState, useTransition, type FormEvent, type ReactNode } from "react";
import {
  courseHoursLabel,
  courseProgress,
  courseSource,
  courseStatuses,
  courseStatusLabel,
  courseStatusTone,
  formatDayMonth,
  formatMinutes,
  nextCourseStatus,
  phaseTitle,
  type Course,
  type CourseStatus,
  type IsoDate,
  type StudySession,
} from "@life/domain";
import { Badge, Button, Drawer, Field, Input, Segmented, Select, Textarea } from "@/components/ui";
import { courseSessionsAction, deleteStudySessionAction, logStudyAction, updateCourseAction } from "./actions";

type Ctx = {
  courses: Course[];
  currentId: string | null;
  today: IsoDate;
  openCourse: (c: Course) => void;
  openLog: (courseId?: string) => void;
};
const LearningContext = createContext<Ctx | null>(null);
const useLearning = () => use(LearningContext)!;

export function LearningProvider({ courses, currentId, today, children }: { courses: Course[]; currentId: string | null; today: IsoDate; children: ReactNode }) {
  const [course, setCourse] = useState<{ open: boolean; id?: string; key: number }>({ open: false, key: 0 });
  const [log, setLog] = useState<{ open: boolean; courseId?: string; key: number }>({ open: false, key: 0 });
  const openCourse = (c: Course) => setCourse((s) => ({ open: true, id: c.id, key: s.key + 1 }));
  const openLog = (courseId?: string) => setLog((s) => ({ open: true, courseId, key: s.key + 1 }));
  const selected = courses.find((c) => c.id === course.id);

  return (
    <LearningContext value={{ courses, currentId, today, openCourse, openLog }}>
      {children}
      <Drawer open={course.open && !!selected} onClose={() => setCourse((s) => ({ ...s, open: false }))} title={selected?.title ?? "Course"}>
        {selected && <CourseForm key={course.key} course={selected} onDone={() => setCourse((s) => ({ ...s, open: false }))} />}
      </Drawer>
      <Drawer open={log.open} onClose={() => setLog((s) => ({ ...s, open: false }))} title="Log study time">
        <LogForm key={log.key} courseId={log.courseId ?? currentId ?? courses[0]?.id ?? ""} onDone={() => setLog((s) => ({ ...s, open: false }))} />
      </Drawer>
    </LearningContext>
  );
}

export function LogStudyButton() {
  const { openLog, courses } = useLearning();
  return (
    <Button variant="primary" icon="plus" onClick={() => openLog()} disabled={!courses.length}>
      Log study time
    </Button>
  );
}

/** One table per phase. Click the status badge to move it on; click the course to edit it. */
export function CourseTables() {
  const { courses, openCourse } = useLearning();
  const [optimistic, setOptimistic] = useOptimistic<Record<string, CourseStatus>, { id: string; status: CourseStatus }>({}, (o, m) => ({ ...o, [m.id]: m.status }));
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();

  const phases = [...new Set(courses.map((c) => c.phase))];
  const statusOf = (c: Course) => optimistic[c.id] ?? c.status;

  function cycle(c: Course) {
    const next = nextCourseStatus[statusOf(c)];
    start(async () => {
      setOptimistic({ id: c.id, status: next });
      const r = await updateCourseAction(c.id, { status: next });
      setError(r.ok ? null : r.error);
    });
  }

  return (
    <>
      {error && (
        <p className="t-label c-coral" role="alert">
          {error}
        </p>
      )}
      {phases.map((phase) => {
        const items = courses.filter((c) => c.phase === phase);
        const done = items.filter((c) => statusOf(c) === "done").length;
        const id = `phase-${phase}`;
        return (
          <section key={phase} className="section" aria-labelledby={id}>
            <div className="section-header">
              <h2 className="section-header__title" id={id}>
                {phaseTitle(phase, items[0]!.phaseName, done, items.length)}
              </h2>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Course</th>
                    <th>Platform</th>
                    <th>Hours</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((c) => {
                    const status = statusOf(c);
                    const progress = courseProgress(c);
                    return (
                      <tr key={c.id}>
                        <td>
                          <button type="button" className="task-row__open" onClick={() => openCourse(c)}>
                            {c.title}
                          </button>
                          {status === "in_progress" && progress && <span className="t-label muted" style={{ display: "block" }}>{progress}</span>}
                        </td>
                        <td>
                          <span style={{ display: "block" }}>{c.provider ?? "—"}</span>
                          <span className="t-label muted">{c.platform}</span>
                        </td>
                        <td>{courseHoursLabel(c)}</td>
                        <td>
                          <button type="button" className="badge-button" onClick={() => cycle(c)} aria-label={`${c.title}: ${courseStatusLabel[status]}. Change to ${courseStatusLabel[nextCourseStatus[status]]}`}>
                            <Badge tone={courseStatusTone[status]}>{courseStatusLabel[status]}</Badge>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </>
  );
}

const num = (v: string) => (v.trim() === "" ? null : Math.max(0, Math.round(Number(v))));

function CourseForm({ course, onDone }: { course: Course; onDone: () => void }) {
  const { openLog } = useLearning();
  const [status, setStatus] = useState<CourseStatus>(course.status);
  const [sectionsDone, setSectionsDone] = useState(course.sectionsDone?.toString() ?? "");
  const [sectionsTotal, setSectionsTotal] = useState(course.sectionsTotal?.toString() ?? "");
  const [hours, setHours] = useState(course.hours?.toString() ?? "");
  const [url, setUrl] = useState(course.url ?? "");
  const [notes, setNotes] = useState(course.notes ?? "");
  const [sessions, setSessions] = useState<StudySession[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let live = true;
    void courseSessionsAction(course.id).then((r) => live && setSessions(r.ok ? r.data : []));
    return () => {
      live = false;
    };
  }, [course.id]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const total = num(sectionsTotal);
    start(async () => {
      const r = await updateCourseAction(course.id, {
        status,
        sectionsDone: num(sectionsDone),
        sectionsTotal: total || null,
        hours: num(hours) || null,
        url: url.trim() || null,
        notes: notes.trim() || null,
      });
      if (r.ok) onDone();
      else setError(r.error);
    });
  }

  function removeSession(id: string) {
    start(async () => {
      const r = await deleteStudySessionAction(id);
      if (r.ok) setSessions((s) => s?.filter((x) => x.id !== id) ?? null);
      else setError(r.error);
    });
  }

  return (
    <form className="stack stack-16" onSubmit={submit}>
      <span className="t-label muted">{[courseSource(course), course.minutesLogged ? `${formatMinutes(course.minutesLogged)} logged` : null].filter(Boolean).join(" · ")}</span>
      <Field label="Status">{() => <Segmented label="Status" value={status} onChange={setStatus} options={courseStatuses.map((s) => ({ value: s, label: courseStatusLabel[s] }))} />}</Field>
      <div className="field-row">
        <Field label="Sections done">{(id) => <Input id={id} type="number" min={0} inputMode="numeric" value={sectionsDone} onChange={(e) => setSectionsDone(e.target.value)} />}</Field>
        <Field label="Sections in total">{(id) => <Input id={id} type="number" min={1} inputMode="numeric" value={sectionsTotal} onChange={(e) => setSectionsTotal(e.target.value)} />}</Field>
      </div>
      <Field label="Estimated hours" hint="Leave empty when the course page gives none.">
        {(id) => <Input id={id} type="number" min={1} inputMode="numeric" value={hours} onChange={(e) => setHours(e.target.value)} />}
      </Field>
      <Field label="Course page">{(id) => <Input id={id} type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.udemy.com/course/…" />}</Field>
      {course.url && (
        <a className="t-label" href={course.url} target="_blank" rel="noreferrer">
          Open the course page
        </a>
      )}
      <Field label="Notes">{(id) => <Textarea id={id} value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} />}</Field>

      <div className="stack stack-8">
        <div className="row-between">
          <span className="field__label">Study sessions</span>
          <Button size="sm" variant="ghost" icon="plus" onClick={() => openLog(course.id)}>
            Log time
          </Button>
        </div>
        {sessions === null ? (
          <span className="t-label muted">Loading…</span>
        ) : sessions.length === 0 ? (
          <span className="t-label muted">No time logged yet.</span>
        ) : (
          <ul className="stack stack-4" style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {sessions.map((s) => (
              <li key={s.id} className="row-between">
                <span className="t-body">
                  {formatDayMonth(s.studiedOn)} · {formatMinutes(s.minutes)}
                  {s.note ? <span className="muted"> · {s.note}</span> : null}
                </span>
                <Button size="sm" variant="ghost" onClick={() => removeSession(s.id)} disabled={pending} aria-label={`Delete ${formatMinutes(s.minutes)} on ${formatDayMonth(s.studiedOn)}`}>
                  Delete
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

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

const QUICK = [15, 30, 45, 60, 90];

function LogForm({ courseId: initial, onDone }: { courseId: string; onDone: () => void }) {
  const { courses, today } = useLearning();
  const [courseId, setCourseId] = useState(initial);
  const [minutes, setMinutes] = useState("30");
  const [studiedOn, setStudiedOn] = useState(today);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const notDone = courses.filter((c) => c.status !== "done" || c.id === initial);

  function submit(e: FormEvent) {
    e.preventDefault();
    const m = Number(minutes);
    if (!Number.isInteger(m) || m < 1) return setError("Enter the minutes you studied, for example 30.");
    start(async () => {
      const r = await logStudyAction({ courseId, minutes: m, studiedOn, note: note.trim() || null });
      if (r.ok) onDone();
      else setError(r.error);
    });
  }

  return (
    <form className="stack stack-16" onSubmit={submit}>
      <Field label="Course">
        {(id) => (
          <Select id={id} value={courseId} onChange={(e) => setCourseId(e.target.value)} required>
            {notDone.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Minutes">
        {(id) => (
          <div className="stack stack-8">
            <div className="chips" role="group" aria-label="Quick minutes">
              {QUICK.map((q) => (
                <button key={q} type="button" className={`chip${minutes === String(q) ? " chip--active" : ""}`} aria-pressed={minutes === String(q)} onClick={() => setMinutes(String(q))}>
                  {formatMinutes(q)}
                </button>
              ))}
            </div>
            <Input id={id} type="number" min={1} max={1440} inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} required />
          </div>
        )}
      </Field>
      <Field label="Day">{(id) => <Input id={id} type="date" value={studiedOn} max={today} onChange={(e) => setStudiedOn(e.target.value)} required />}</Field>
      <Field label="Note (optional)">{(id) => <Input id={id} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Big O, arrays" />}</Field>
      {courses.find((c) => c.id === courseId)?.status === "not_started" && <span className="t-label muted">This course moves to in progress.</span>}
      {error && (
        <p className="t-label c-coral" role="alert">
          {error}
        </p>
      )}
      <div className="row-between">
        <span />
        <Button variant="primary" type="submit" disabled={pending || !courseId}>
          {pending ? "Saving…" : "Log time"}
        </Button>
      </div>
    </form>
  );
}
