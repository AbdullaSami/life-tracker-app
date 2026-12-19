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
  type Phase,
  type StudySession,
} from "@life/domain";
import { Badge, Button, Drawer, Field, Input, Segmented, Select, Textarea } from "@/components/ui";
import {
  courseSessionsAction,
  createCourseAction,
  createPhaseAction,
  deleteCourseAction,
  deletePhaseAction,
  deleteStudySessionAction,
  logStudyAction,
  renamePhaseAction,
  updateCourseAction,
  updateStudySessionAction,
} from "./actions";

type Ctx = {
  courses: Course[];
  phases: Phase[];
  currentId: string | null;
  today: IsoDate;
  openCourse: (c: Course) => void;
  addCourse: (phase?: number) => void;
  openPhase: (phase?: Phase) => void;
  openLog: (courseId?: string, session?: StudySession) => void;
};
const LearningContext = createContext<Ctx | null>(null);
const useLearning = () => use(LearningContext)!;

type CourseDrawer = { open: boolean; id?: string; newInPhase?: number; key: number };
type LogDrawer = { open: boolean; courseId?: string; session?: StudySession; key: number };
type PhaseDrawer = { open: boolean; phase?: Phase; key: number };

export function LearningProvider({ courses, phases, currentId, today, children }: { courses: Course[]; phases: Phase[]; currentId: string | null; today: IsoDate; children: ReactNode }) {
  const [course, setCourse] = useState<CourseDrawer>({ open: false, key: 0 });
  const [log, setLog] = useState<LogDrawer>({ open: false, key: 0 });
  const [phase, setPhase] = useState<PhaseDrawer>({ open: false, key: 0 });
  const openCourse = (c: Course) => setCourse((s) => ({ open: true, id: c.id, key: s.key + 1 }));
  const addCourse = (inPhase?: number) => setCourse((s) => ({ open: true, newInPhase: inPhase ?? phases[0]?.phase, key: s.key + 1 }));
  const openPhase = (p?: Phase) => setPhase((s) => ({ open: true, phase: p, key: s.key + 1 }));
  const openLog = (courseId?: string, session?: StudySession) => setLog((s) => ({ open: true, courseId, session, key: s.key + 1 }));
  const selected = courses.find((c) => c.id === course.id);
  const closeCourse = () => setCourse((s) => ({ ...s, open: false }));
  const creating = course.open && !course.id && course.newInPhase !== undefined;

  return (
    <LearningContext value={{ courses, phases, currentId, today, openCourse, addCourse, openPhase, openLog }}>
      {children}
      <Drawer open={course.open && (!!selected || creating)} onClose={closeCourse} title={selected?.title ?? "New course"}>
        {selected ? <CourseForm key={course.key} course={selected} onDone={closeCourse} /> : creating ? <CourseForm key={course.key} phase={course.newInPhase!} onDone={closeCourse} /> : null}
      </Drawer>
      <Drawer open={phase.open} onClose={() => setPhase((s) => ({ ...s, open: false }))} title={phase.phase ? `Phase ${phase.phase.phase}` : "New phase"}>
        <PhaseForm key={phase.key} phase={phase.phase} onDone={() => setPhase((s) => ({ ...s, open: false }))} />
      </Drawer>
      <Drawer open={log.open} onClose={() => setLog((s) => ({ ...s, open: false }))} title={log.session ? "Edit study time" : "Log study time"}>
        <LogForm key={log.key} courseId={log.courseId ?? currentId ?? courses[0]?.id ?? ""} session={log.session} onDone={() => setLog((s) => ({ ...s, open: false }))} />
      </Drawer>
    </LearningContext>
  );
}

export function LearningActions() {
  const { openLog, openPhase, addCourse, courses, phases } = useLearning();
  return (
    <>
      <Button icon="plus" onClick={() => openPhase()}>
        Add phase
      </Button>
      <Button icon="plus" onClick={() => addCourse()} disabled={!phases.length}>
        Add course
      </Button>
      <Button variant="primary" icon="plus" onClick={() => openLog()} disabled={!courses.length}>
        Log study time
      </Button>
    </>
  );
}

/** One table per phase. Click the status badge to move it on; click the course to edit it. */
export function CourseTables() {
  const { courses, phases, openCourse, addCourse, openPhase } = useLearning();
  const [optimistic, setOptimistic] = useOptimistic<Record<string, CourseStatus>, { id: string; status: CourseStatus }>({}, (o, m) => ({ ...o, [m.id]: m.status }));
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();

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
      {phases.map((p) => {
        const phase = p.phase;
        const items = courses.filter((c) => c.phase === phase);
        const done = items.filter((c) => statusOf(c) === "done").length;
        const id = `phase-${phase}`;
        return (
          <section key={phase} className="section" aria-labelledby={id}>
            <div className="section-header">
              <h2 className="section-header__title" id={id}>
                {phaseTitle(phase, p.name, done, items.length)}
              </h2>
              <div className="row" style={{ gap: 8 }}>
                <Button size="sm" variant="ghost" onClick={() => addCourse(phase)}>
                  Add course
                </Button>
                <Button size="sm" variant="ghost" onClick={() => openPhase(p)}>
                  Edit phase
                </Button>
              </div>
            </div>
            {items.length === 0 ? (
              <p className="t-label muted">No courses in this phase yet.</p>
            ) : (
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
                            {c.minutesLogged > 0 && <span className="t-label muted" style={{ display: "block" }}>{formatMinutes(c.minutesLogged)} studied</span>}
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
            )}
          </section>
        );
      })}
    </>
  );
}

function PhaseForm({ phase, onDone }: { phase?: Phase; onDone: () => void }) {
  const [name, setName] = useState(phase?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = phase ? await renamePhaseAction(phase.phase, name) : await createPhaseAction({ name });
      if (r.ok) onDone();
      else setError(r.error);
    });
  }

  function remove() {
    if (!phase) return;
    const what = phase.courseCount ? `Delete phase ${phase.phase}, its ${phase.courseCount} ${phase.courseCount === 1 ? "course" : "courses"} and their study time?` : `Delete phase ${phase.phase}?`;
    if (!confirm(what)) return;
    start(async () => {
      const r = await deletePhaseAction(phase.phase);
      if (r.ok) onDone();
      else setError(r.error);
    });
  }

  return (
    <form className="stack stack-16" onSubmit={submit}>
      <Field label="Name" hint={phase ? undefined : "The next number is used: you can add courses to it afterwards."}>
        {(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} maxLength={100} placeholder="CS foundations" required autoFocus />}
      </Field>
      {error && (
        <p className="t-label c-coral" role="alert">
          {error}
        </p>
      )}
      <div className="row-between">
        {phase ? (
          <Button variant="danger" onClick={remove} disabled={pending}>
            Delete phase
          </Button>
        ) : (
          <span />
        )}
        <Button variant="primary" type="submit" disabled={pending || !name.trim()}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}

const num = (v: string) => (v.trim() === "" ? null : Math.max(0, Math.round(Number(v))));

function CourseForm({ course, phase: newPhase, onDone }: { course?: Course; phase?: number; onDone: () => void }) {
  const { openLog, phases } = useLearning();
  const [title, setTitle] = useState(course?.title ?? "");
  const [phase, setPhase] = useState(course?.phase ?? newPhase ?? phases[0]?.phase ?? 1);
  const [provider, setProvider] = useState(course?.provider ?? "");
  const [platform, setPlatform] = useState(course?.platform ?? "");
  const [status, setStatus] = useState<CourseStatus>(course?.status ?? "not_started");
  const [sectionsDone, setSectionsDone] = useState(course?.sectionsDone?.toString() ?? "");
  const [sectionsTotal, setSectionsTotal] = useState(course?.sectionsTotal?.toString() ?? "");
  const [hours, setHours] = useState(course?.hours?.toString() ?? "");
  const [url, setUrl] = useState(course?.url ?? "");
  const [notes, setNotes] = useState(course?.notes ?? "");
  const [sessions, setSessions] = useState<StudySession[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!course) return;
    let live = true;
    void courseSessionsAction(course.id).then((r) => live && setSessions(r.ok ? r.data : []));
    return () => {
      live = false;
    };
  }, [course]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const total = num(sectionsTotal);
    const body = {
      title: title.trim(),
      provider: provider.trim() || null,
      platform: platform.trim() || null,
      status,
      sectionsDone: num(sectionsDone),
      sectionsTotal: total || null,
      hours: num(hours) || null,
      url: url.trim() || null,
      notes: notes.trim() || null,
    };
    start(async () => {
      const r = course ? await updateCourseAction(course.id, { ...body, phase }) : await createCourseAction({ ...body, phase });
      if (r.ok) onDone();
      else setError(r.error);
    });
  }

  function removeCourse() {
    if (!course) return;
    const logged = course.minutesLogged ? ` and the ${formatMinutes(course.minutesLogged)} you logged on it` : "";
    if (!confirm(`Delete “${course.title}”${logged}?`)) return;
    start(async () => {
      const r = await deleteCourseAction(course.id);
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
      {course && <span className="t-label muted">{[courseSource(course), course.minutesLogged ? `${formatMinutes(course.minutesLogged)} logged` : null].filter(Boolean).join(" · ")}</span>}
      <Field label="Title">{(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required autoFocus={!course} />}</Field>
      <Field label="Phase">
        {(id) => (
          <Select id={id} value={phase} onChange={(e) => setPhase(Number(e.target.value))}>
            {phases.map((p) => (
              <option key={p.phase} value={p.phase}>
                {`Phase ${p.phase} · ${p.name}`}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <div className="field-row">
        <Field label="Taught by">{(id) => <Input id={id} value={provider} onChange={(e) => setProvider(e.target.value)} placeholder="Andrei Neagoie" />}</Field>
        <Field label="Platform">{(id) => <Input id={id} value={platform} onChange={(e) => setPlatform(e.target.value)} placeholder="Udemy" />}</Field>
      </div>
      <Field label="Status">{() => <Segmented label="Status" value={status} onChange={setStatus} options={courseStatuses.map((x) => ({ value: x, label: courseStatusLabel[x] }))} />}</Field>
      <div className="field-row">
        <Field label="Sections done">{(id) => <Input id={id} type="number" min={0} inputMode="numeric" value={sectionsDone} onChange={(e) => setSectionsDone(e.target.value)} />}</Field>
        <Field label="Sections in total">{(id) => <Input id={id} type="number" min={1} inputMode="numeric" value={sectionsTotal} onChange={(e) => setSectionsTotal(e.target.value)} />}</Field>
      </div>
      <Field label="Estimated hours" hint="Leave empty when the course page gives none.">
        {(id) => <Input id={id} type="number" min={1} inputMode="numeric" value={hours} onChange={(e) => setHours(e.target.value)} />}
      </Field>
      <Field label="Course page">{(id) => <Input id={id} type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.udemy.com/course/…" />}</Field>
      {course?.url && (
        <a className="t-label" href={course.url} target="_blank" rel="noreferrer">
          Open the course page
        </a>
      )}
      <Field label="Notes">{(id) => <Textarea id={id} value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} />}</Field>

      {course && (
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
              {sessions.map((x) => (
                <li key={x.id} className="row-between">
                  <span className="t-body">
                    {formatDayMonth(x.studiedOn)} · {formatMinutes(x.minutes)}
                    {x.note ? <span className="muted"> · {x.note}</span> : null}
                  </span>
                  <span className="row" style={{ gap: 4 }}>
                    <Button size="sm" variant="ghost" onClick={() => openLog(course.id, x)} aria-label={`Edit ${formatMinutes(x.minutes)} on ${formatDayMonth(x.studiedOn)}`}>
                      Edit
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => removeSession(x.id)} disabled={pending} aria-label={`Delete ${formatMinutes(x.minutes)} on ${formatDayMonth(x.studiedOn)}`}>
                      Delete
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {error && (
        <p className="t-label c-coral" role="alert">
          {error}
        </p>
      )}
      <div className="row-between">
        {course ? (
          <Button variant="danger" onClick={removeCourse} disabled={pending}>
            Delete course
          </Button>
        ) : (
          <span />
        )}
        <Button variant="primary" type="submit" disabled={pending || !title.trim()}>
          {pending ? "Saving…" : course ? "Save" : "Add course"}
        </Button>
      </div>
    </form>
  );
}

const QUICK = [15, 30, 45, 60, 90];

function LogForm({ courseId: initial, session, onDone }: { courseId: string; session?: StudySession; onDone: () => void }) {
  const { courses, today } = useLearning();
  const [courseId, setCourseId] = useState(initial);
  const [minutes, setMinutes] = useState(session ? String(session.minutes) : "30");
  const [studiedOn, setStudiedOn] = useState(session?.studiedOn ?? today);
  const [note, setNote] = useState(session?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const notDone = courses.filter((c) => c.status !== "done" || c.id === initial);

  function submit(e: FormEvent) {
    e.preventDefault();
    const m = Number(minutes);
    if (!Number.isInteger(m) || m < 1) return setError("Enter the minutes you studied, for example 30.");
    start(async () => {
      const r = session ? await updateStudySessionAction(session.id, { minutes: m, studiedOn, note: note.trim() || null }) : await logStudyAction({ courseId, minutes: m, studiedOn, note: note.trim() || null });
      if (r.ok) onDone();
      else setError(r.error);
    });
  }

  return (
    <form className="stack stack-16" onSubmit={submit}>
      <Field label="Course">
        {(id) => (
          <Select id={id} value={courseId} onChange={(e) => setCourseId(e.target.value)} disabled={!!session} required>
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
      {!session && courses.find((c) => c.id === courseId)?.status === "not_started" && <span className="t-label muted">This course moves to in progress.</span>}
      {error && (
        <p className="t-label c-coral" role="alert">
          {error}
        </p>
      )}
      <div className="row-between">
        <span />
        <Button variant="primary" type="submit" disabled={pending || !courseId}>
          {pending ? "Saving…" : session ? "Save" : "Log time"}
        </Button>
      </div>
    </form>
  );
}
