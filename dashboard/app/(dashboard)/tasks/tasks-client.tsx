"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition, type FormEvent, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import Link from "next/link";
import {
  bySortOrder,
  formatMoney,
  placeInProject,
  parseAmountToMinor,
  currencies,
  fromLocalInput,
  groupTasks,
  projectAreaLabel,
  projectAreas,
  projectStatusLabel,
  projectStatuses,
  taskBucket,
  taskDueLabel,
  taskMeta,
  taskPriorities,
  taskPriorityLabel,
  taskStatuses,
  taskStatusLabel,
  toLocalInput,
  type IsoDate,
  type Milestone,
  type Project,
  type ProjectArea,
  type ProjectStatus,
  type Task,
  type TaskPriority,
  type TaskStatus,
} from "@life/domain";
import { Badge, Button, Drawer, Empty, Field, Input, PageHeader, Segmented, Select, SortHandle, TaskRow, Textarea, followPointer, useEdgeScroll } from "@/components/ui";
import { cx } from "@/lib/cx";
import { useSetParams } from "../money/toolbar";
import { moveTaskAction } from "../projects/actions";
import { deleteProjectAction, deleteTaskAction, saveProjectAction, saveTaskAction, setTaskStatusAction } from "./actions";

export type Ctx = { today: IsoDate; tz: string; projectName: (id: string | null) => string | null };

/** Projects and tasks: a board you drag cards across, or a list by due date. */
export function TasksView({
  tasks: initial,
  projects,
  milestones,
  scope,
  today,
  tz,
  view,
  project,
}: {
  tasks: Task[];
  projects: Project[];
  milestones: Milestone[];
  /** daily: everyday tasks with no project; projects: project tasks, milestones and payments */
  scope: "daily" | "projects";
  today: IsoDate;
  tz: string;
  view: "board" | "list";
  project: string | null;
}) {
  const setParams = useSetParams();
  const [tasks, moveTask] = useOptimistic(initial, (ts: Task[], m: { id: string; status: TaskStatus | null; order?: TaskOrder }) => {
    const place = new Map(m.order?.ids.map((id, i) => [id, i]));
    return ts.map((t) => ({
      ...t,
      ...(t.id === m.id && m.status ? { status: m.status, completedAt: m.status === "done" ? new Date().toISOString() : null } : {}),
      ...(place.has(t.id) ? { sortOrder: place.get(t.id)! } : {}),
    }));
  });
  const [taskForm, setTaskForm] = useState<{ open: boolean; task?: Task; key: number }>({ open: false, key: 0 });
  const [projectForm, setProjectForm] = useState<{ open: boolean; project?: Project; key: number }>({ open: false, key: 0 });
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();

  const names = new Map(projects.map((p) => [p.id, p.name]));
  const ctx: Ctx = { today, tz, projectName: (id) => (id ? (names.get(id) ?? null) : null) };
  const shown = scope === "daily" ? tasks.filter((t) => !t.projectId) : tasks.filter((t) => t.projectId && (!project || t.projectId === project));
  const selected = projects.find((p) => p.id === project);
  const openTask = (task?: Task) => setTaskForm((s) => ({ open: true, task, key: s.key + 1 }));
  const openProject = (p?: Project) => setProjectForm((s) => ({ open: true, project: p, key: s.key + 1 }));

  /** Optimistic status change (tick in the list); it rolls back on its own if saving fails. */
  function setStatus(id: string, status: TaskStatus) {
    start(async () => {
      moveTask({ id, status });
      const r = await setTaskStatusAction(id, status);
      setError(r.ok ? null : r.error);
    });
  }

  /** A card dropped on the board: its new status, its new place in its project's order, or both. */
  function dropCard(id: string, status: TaskStatus | null, order: TaskOrder) {
    start(async () => {
      moveTask({ id, status, order });
      const r = order ? await moveTaskAction(id, status, order) : await setTaskStatusAction(id, status!);
      setError(r.ok ? null : r.error);
    });
  }
  const rank = new Map(projects.map((p, i) => [p.id, i]));
  const projectRank = (id: string | null) => (id ? (rank.get(id) ?? projects.length) : -1);

  const chips = projects.filter((p) => p.status === "active" || p.status === "on_hold");

  return (
    <>
      <PageHeader
        title={scope === "daily" ? "Daily tasks" : "Projects"}
        actions={
          <>
            <div style={{ width: 220 }}>
              <Segmented
                label="Show"
                value={scope}
                onChange={(v) => setParams({ scope: v === "daily" ? null : v, project: null })}
                options={[
                  { value: "daily", label: "Daily" },
                  { value: "projects", label: "Projects" },
                ]}
              />
            </div>
            <div style={{ width: 200 }}>
              <Segmented
                label="View"
                value={view}
                onChange={(v) => setParams({ view: v === "board" ? null : v })}
                options={[
                  { value: "list", label: "List" },
                  { value: "board", label: "Board" },
                ]}
              />
            </div>
            {scope === "projects" && (
              <Button icon="folder" onClick={() => openProject()}>
                New project
              </Button>
            )}
            <Button variant="primary" icon="plus" onClick={() => openTask()}>
              Add task
            </Button>
          </>
        }
      />

      {scope === "projects" && (
      <div className="row-between" style={{ flexWrap: "wrap" }}>
        <div className="chips" role="radiogroup" aria-label="Project">
          {[{ id: null as string | null, name: "All projects" }, ...chips].map((p) => (
            <button
              key={p.id ?? "all"}
              type="button"
              role="radio"
              aria-checked={project === p.id}
              className={cx("chip", project === p.id && "chip--active")}
              onClick={() => setParams({ project: p.id })}
            >
              {p.name}
            </button>
          ))}
        </div>
        {selected && (
          <Button size="sm" variant="ghost" onClick={() => openProject(selected)}>
            Edit {selected.name}
          </Button>
        )}
      </div>
      )}

      {error && (
        <p className="t-label c-coral" role="alert">
          {error}
        </p>
      )}

      {view === "board" ? (
        <Board tasks={shown} ctx={ctx} scope={scope} projectRank={projectRank} onOpen={openTask} onMove={dropCard} />
      ) : (
        <TaskList tasks={shown} ctx={ctx} onOpen={openTask} onToggle={(id, done) => setStatus(id, done ? "done" : "todo")} />
      )}

      {scope === "projects" && <ProjectsTable projects={projects} onOpen={openProject} />}

      <Drawer open={taskForm.open} onClose={() => setTaskForm((s) => ({ ...s, open: false }))} title={taskForm.task ? "Edit task" : "Add task"}>
        <TaskForm
          key={taskForm.key}
          task={taskForm.task}
          projects={projects}
          milestones={milestones}
          defaultProject={scope === "projects" ? project : null}
          ctx={ctx}
          onDone={() => setTaskForm((s) => ({ ...s, open: false }))}
        />
      </Drawer>
      <Drawer open={projectForm.open} onClose={() => setProjectForm((s) => ({ ...s, open: false }))} title={projectForm.project ? "Edit project" : "New project"}>
        <ProjectForm
          key={projectForm.key}
          project={projectForm.project}
          onDone={(deleted) => {
            setProjectForm((s) => ({ ...s, open: false }));
            if (deleted) setParams({ project: null });
          }}
        />
      </Drawer>
    </>
  );
}

// ---------- Board ----------

const COLUMNS: { status: TaskStatus; title: string }[] = [
  { status: "todo", title: "To do" },
  { status: "doing", title: "Doing" },
  { status: "done", title: "Done this week" },
];

export type TaskOrder = { projectId: string; ids: string[] } | null;

/**
 * Cards you drag between columns, and, for projects, up and down into your own order.
 * A mouse drags the whole card; a finger drags the grip, so the page still scrolls. Arrow keys on the grip work too.
 * Daily tasks stay sorted by date; project tasks follow each project's order.
 */
function Board({
  tasks,
  ctx,
  scope,
  projectRank,
  onOpen,
  onMove,
}: {
  tasks: Task[];
  ctx: Ctx;
  scope: "daily" | "projects";
  projectRank: (id: string | null) => number;
  onOpen: (t: Task) => void;
  onMove: (id: string, status: TaskStatus | null, order: TaskOrder) => void;
}) {
  const [drag, setDrag] = useState<{ id: string; status: TaskStatus; index: number } | null>(null);
  const [said, setSaid] = useState("");
  const cards = useRef(new Map<string, HTMLElement>());
  const grips = useRef(new Map<string, HTMLButtonElement>());
  const focusAfter = useRef<string | null>(null);
  const dragged = useRef(false);
  const edge = useEdgeScroll();
  const manual = scope === "projects";

  useEffect(() => {
    const id = focusAfter.current;
    focusAfter.current = null;
    if (id) grips.current.get(id)?.focus();
  });

  const sorted = (status: TaskStatus): Task[] => {
    const list = tasks.filter((t) => t.status === status);
    if (manual) return [...list].sort((a, b) => projectRank(a.projectId) - projectRank(b.projectId) || bySortOrder(a, b));
    const g = groupTasks(list, ctx.today, ctx.tz);
    return [...g.overdue, ...g.today, ...g.upcoming, ...g.someday, ...g.done];
  };
  const base = Object.fromEntries(COLUMNS.map((c) => [c.status, sorted(c.status)])) as Record<TaskStatus, Task[]>;
  /** A column as it shows now: while you drag, the card sits where it would land. */
  const shown = (status: TaskStatus): Task[] => {
    const items = base[status];
    if (!drag) return items;
    const card = tasks.find((t) => t.id === drag.id);
    const rest = items.filter((t) => t.id !== drag.id);
    if (!card || drag.status !== status) return rest;
    return [...rest.slice(0, drag.index), card, ...rest.slice(drag.index)];
  };

  /** Save where a card landed: a new status, a new place in its project's order, or both. */
  function drop(t: Task, status: TaskStatus, index: number) {
    const rest = base[status].filter((x) => x.id !== t.id);
    const column = [...rest.slice(0, index), t, ...rest.slice(index)];
    let order: TaskOrder = null;
    if (manual && t.projectId) {
      const projectOrder = tasks.filter((x) => x.projectId === t.projectId).sort(bySortOrder).map((x) => x.id);
      const next = placeInProject(projectOrder, column, t.id);
      if (next.join() !== projectOrder.join()) order = { projectId: t.projectId, ids: next };
    }
    const newStatus = status !== t.status ? status : null;
    if (!newStatus && !order) return;
    onMove(t.id, newStatus, order);
    const col = COLUMNS.find((c) => c.status === status)!.title;
    setSaid(`${t.title}: moved to ${col}${manual ? `, place ${column.indexOf(t) + 1} of ${column.length}` : ""}`);
  }

  /** Where the pointer is: the column under it, and the place among that column's other cards. */
  function target(id: string, x: number, y: number, last: TaskStatus): { status: TaskStatus; index: number } {
    const col = (document.elementFromPoint(x, y)?.closest("[data-col]") as HTMLElement | null)?.dataset.col as TaskStatus | undefined;
    const status = col ?? last;
    const others = base[status].filter((t) => t.id !== id);
    let index = others.length;
    for (let i = 0; i < others.length; i++) {
      const r = cards.current.get(others[i]!.id)?.getBoundingClientRect();
      if (r && y < r.top + r.height / 2) {
        index = i;
        break;
      }
    }
    return { status, index };
  }

  /** Start following the pointer. With a mouse the drag starts once it has moved a little, so a click still opens the card. */
  function begin(e: ReactPointerEvent, t: Task, now: boolean) {
    if (e.button !== 0) return;
    if (now) e.preventDefault();
    const x0 = e.clientX;
    const y0 = e.clientY;
    let started = false;
    let at = { status: t.status, index: base[t.status].findIndex((x) => x.id === t.id) };
    const startDrag = () => {
      started = true;
      dragged.current = true;
      setDrag({ id: t.id, ...at });
    };
    if (now) startDrag();
    followPointer(
      (ev) => {
        if (!started) {
          if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
          startDrag();
        }
        edge.current = ev.clientY;
        const next = target(t.id, ev.clientX, ev.clientY, at.status);
        if (next.status !== at.status || next.index !== at.index) {
          at = next;
          setDrag({ id: t.id, ...at });
        }
      },
      (cancelled) => {
        edge.current = null;
        setDrag(null);
        if (started && !cancelled) drop(t, at.status, at.index);
        // The click that ends a drag must not open the card
        setTimeout(() => (dragged.current = false), 0);
      },
    );
  }

  /** Arrow keys on the grip: up and down within the column (projects), left and right to the next column. */
  function key(e: KeyboardEvent, t: Task) {
    const ci = COLUMNS.findIndex((c) => c.status === t.status);
    const index = base[t.status].findIndex((x) => x.id === t.id);
    let to: { status: TaskStatus; index: number } | null = null;
    if ((e.key === "ArrowUp" || e.key === "ArrowDown") && manual) to = { status: t.status, index: index + (e.key === "ArrowUp" ? -1 : 1) };
    else if (e.key === "ArrowLeft" && ci > 0) to = { status: COLUMNS[ci - 1]!.status, index: Math.min(index, base[COLUMNS[ci - 1]!.status].length) };
    else if (e.key === "ArrowRight" && ci < COLUMNS.length - 1) to = { status: COLUMNS[ci + 1]!.status, index: Math.min(index, base[COLUMNS[ci + 1]!.status].length) };
    if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    if (!to || to.index < 0 || (to.status === t.status && to.index >= base[t.status].length)) return;
    focusAfter.current = t.id;
    drop(t, to.status, to.index);
  }

  return (
    <div className="board">
      {COLUMNS.map((col) => {
        const items = shown(col.status);
        return (
          <section key={col.status} data-col={col.status} className={cx("board__col", drag?.status === col.status && "board__col--over")} aria-label={col.title}>
            <div className="board__head">
              <span>{col.title}</span>
              <span>{items.length}</span>
            </div>
            {items.length === 0 && <span className="t-label muted" style={{ padding: "4px" }}>{col.status === "done" ? "Nothing done this week yet." : "Drop a task here."}</span>}
            {items.map((t) => {
              const bucket = taskBucket(t, ctx.today, ctx.tz);
              const meta = taskMeta(t, ctx.projectName(t.projectId), ctx.today, ctx.tz);
              return (
                <div
                  key={t.id}
                  ref={(el) => {
                    if (el) cards.current.set(t.id, el);
                    else cards.current.delete(t.id);
                  }}
                  className={cx("card", drag?.id === t.id && "card--dragging")}
                  data-dragging={drag?.id === t.id ? "" : undefined}
                  onPointerDown={(e) => {
                    if (e.pointerType === "mouse" && !(e.target as Element).closest(".sort-handle")) begin(e, t, false);
                  }}
                >
                  <button type="button" className="card__open" onClick={() => !dragged.current && onOpen(t)} aria-label={`${t.title}, ${meta}. Open to edit.`}>
                    <span className="card__title">{t.title}</span>
                    <span className="row-between">
                      <span className="t-label muted">{[meta, t.ctaPhone ? `☎ ${t.ctaPhone}` : ""].filter(Boolean).join(" · ")}</span>
                      {bucket === "overdue" ? <Badge tone="coral">Overdue</Badge> : bucket === "today" ? <Badge tone="brass">Today</Badge> : t.priority === "high" && t.status !== "done" ? <Badge tone="coral">High</Badge> : null}
                    </span>
                  </button>
                  <SortHandle
                    className="card__grip"
                    label={t.title}
                    buttonRef={(el) => {
                      if (el) grips.current.set(t.id, el);
                      else grips.current.delete(t.id);
                    }}
                    onPointerDown={(e) => begin(e, t, true)}
                    onKeyDown={(e) => key(e, t)}
                  />
                </div>
              );
            })}
          </section>
        );
      })}
      <span className="visually-hidden" role="status" aria-live="polite">
        {said}
      </span>
    </div>
  );
}

// ---------- List ----------

function TaskList({ tasks, ctx, onOpen, onToggle }: { tasks: Task[]; ctx: Ctx; onOpen: (t: Task) => void; onToggle: (id: string, done: boolean) => void }) {
  const g = groupTasks(tasks, ctx.today, ctx.tz);
  const sections: { title: string; items: Task[] }[] = [
    { title: "Overdue", items: g.overdue },
    { title: "Today", items: g.today },
    { title: "Upcoming", items: g.upcoming },
    { title: "No date", items: g.someday },
    { title: "Done this week", items: g.done },
  ].filter((s) => s.items.length);
  if (!sections.length) return <div className="panel"><Empty>No tasks here. Add one, or turn a portfolio message into a project.</Empty></div>;
  return (
    <div className="stack stack-24">
      {sections.map((s) => (
        <section key={s.title} className="section" aria-label={s.title}>
          <div className="section-header">
            <h2 className="section-header__title">{s.title}</h2>
            <span className="t-label muted">{s.items.length}</span>
          </div>
          <div className="panel panel--list">
            {s.items.map((t) => (
              <TaskRow
                key={t.id}
                title={t.title}
                meta={taskMeta(t, ctx.projectName(t.projectId), ctx.today, ctx.tz) + (t.startAt && t.status !== "done" ? ` · starts ${taskDueLabel({ status: "todo", priority: t.priority, completedAt: null, dueAt: t.startAt }, ctx.today, ctx.tz)}` : "")}
                done={t.status === "done"}
                overdue={s.title === "Overdue"}
                onToggle={(done) => onToggle(t.id, done)}
                onOpen={() => onOpen(t)}
                phone={t.ctaPhone}
                phoneLabel={t.ctaLabel}
                badge={t.status === "doing" ? <Badge tone="lapis">Doing</Badge> : t.priority === "high" && t.status !== "done" ? <Badge tone="coral">High</Badge> : undefined}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function ProjectsTable({ projects, onOpen }: { projects: Project[]; onOpen: (p: Project) => void }) {
  return (
    <section className="section" aria-labelledby="projects">
      <div className="section-header">
        <h2 className="section-header__title" id="projects">
          Projects
        </h2>
      </div>
      <div className="table-wrap">
        {projects.length === 0 ? (
          <Empty>No projects yet.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Project</th>
                <th>Status</th>
                <th>Due</th>
                <th className="num">Income</th>
                <th className="num">Collected</th>
                <th className="num">Budget</th>
                <th className="num">Spent</th>
                <th className="num">Milestones</th>
                <th className="num">Open tasks</th>
                <th className="num" />
              </tr>
            </thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={`/projects/${p.id}`}>{p.name}</Link>
                    <div className="t-label muted">{projectAreaLabel[p.area]}</div>
                  </td>
                  <td>
                    <Badge tone={p.status === "active" ? "nile" : p.status === "on_hold" ? "brass" : "neutral"}>{projectStatusLabel[p.status]}</Badge>
                  </td>
                  <td>{p.dueOn ?? "—"}</td>
                  <td className="num">{p.incomeMinor ? formatMoney(p.incomeMinor, p.currency) : "—"}</td>
                  <td className="num">{p.plannedMinor || p.collectedMinor ? formatMoney(p.collectedMinor, p.currency) : "—"}</td>
                  <td className="num">{p.budgetMinor ? formatMoney(p.budgetMinor, p.currency) : "—"}</td>
                  <td className={cx("num", p.budgetMinor && p.spentMinor > p.budgetMinor ? "c-coral" : undefined)}>{p.spentMinor ? formatMoney(p.spentMinor, p.currency) : "—"}</td>
                  <td className="num">{p.milestoneCount ? `${p.milestonesDone}/${p.milestoneCount}` : "—"}</td>
                  <td className="num">{p.openTaskCount}</td>
                  <td className="num">
                    <Button size="sm" variant="ghost" onClick={() => onOpen(p)}>
                      Edit
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

// ---------- Forms ----------

export function TaskForm({ task, projects, milestones, defaultProject, ctx, onDone }: { task?: Task; projects: Project[]; milestones: Milestone[]; defaultProject: string | null; ctx: Ctx; onDone: () => void }) {
  const local = task?.dueAt ? toLocalInput(task.dueAt, ctx.tz) : "";
  const [title, setTitle] = useState(task?.title ?? "");
  const [projectId, setProjectId] = useState(task ? (task.projectId ?? "") : (defaultProject ?? ""));
  const [day, setDay] = useState(local.slice(0, 10));
  const [time, setTime] = useState(local.slice(11, 16) === "00:00" ? "" : local.slice(11, 16));
  const startLocal = task?.startAt ? toLocalInput(task.startAt, ctx.tz) : "";
  const [startDay, setStartDay] = useState(startLocal.slice(0, 10));
  const [startTime, setStartTime] = useState(startLocal.slice(11, 16) === "00:00" ? "" : startLocal.slice(11, 16));
  const [milestoneId, setMilestoneId] = useState(task?.milestoneId ?? "");
  const [phone, setPhone] = useState(task?.ctaPhone ?? "");
  const [phoneLabel, setPhoneLabel] = useState(task?.ctaLabel ?? "");
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? "normal");
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? "todo");
  const [notes, setNotes] = useState(task?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    const dueAt = day ? fromLocalInput(`${day}T${time || "00:00"}`, ctx.tz) : null;
    start(async () => {
      const startAt = startDay ? fromLocalInput(`${startDay}T${startTime || "00:00"}`, ctx.tz) : null;
      const r = await saveTaskAction(task?.id ?? null, {
        title,
        projectId: projectId || null,
        milestoneId: projectId && milestoneId ? milestoneId : null,
        startAt,
        dueAt,
        ctaPhone: phone.trim() || null,
        ctaLabel: phone.trim() ? phoneLabel.trim() || null : null,
        priority,
        status,
        notes: notes.trim() || null,
      });
      if (r.ok) onDone();
      else setError(r.error);
    });
  }

  function remove() {
    if (!task || !confirm(`Delete “${task.title}”?`)) return;
    start(async () => {
      const r = await deleteTaskAction(task.id);
      if (r.ok) onDone();
      else setError(r.error);
    });
  }

  const open = projects.filter((p) => p.status === "active" || p.status === "on_hold" || p.id === task?.projectId);
  return (
    <form className="stack stack-16" onSubmit={submit}>
      <Field label="Task">{(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} autoFocus placeholder="Send the homepage draft" />}</Field>
      <Field label="Project">
        {(id) => (
          <Select id={id} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">No project</option>
            {open.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {projectId && milestones.some((m) => m.projectId === projectId) && (
        <Field label="Milestone">
          {(id) => (
            <Select id={id} value={milestoneId} onChange={(e) => setMilestoneId(e.target.value)}>
              <option value="">No milestone</option>
              {milestones
                .filter((m) => m.projectId === projectId)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
            </Select>
          )}
        </Field>
      )}
      <div className="field-row">
        <Field label="Start" hint="When to begin (optional)">
          {(id) => <Input id={id} type="date" value={startDay} onChange={(e) => setStartDay(e.target.value)} />}
        </Field>
        <Field label="Start time (optional)">{(id) => <Input id={id} type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} disabled={!startDay} />}</Field>
      </div>
      <div className="field-row">
        <Field label="Due" hint={day ? taskDueLabel({ status: "todo", priority, completedAt: null, dueAt: fromLocalInput(`${day}T${time || "00:00"}`, ctx.tz) }, ctx.today, ctx.tz) : "No date"}>
          {(id) => <Input id={id} type="date" value={day} onChange={(e) => setDay(e.target.value)} />}
        </Field>
        <Field label="Time (optional)">{(id) => <Input id={id} type="time" value={time} onChange={(e) => setTime(e.target.value)} disabled={!day} />}</Field>
      </div>
      <div className="field-row">
        <Field label="Call button: number" hint="Shows a Call button on the task">
          {(id) => <Input id={id} type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+20 100 123 4567" />}
        </Field>
        <Field label="Button says">{(id) => <Input id={id} value={phoneLabel} onChange={(e) => setPhoneLabel(e.target.value)} maxLength={40} placeholder="Call Hany" disabled={!phone.trim()} />}</Field>
      </div>
      <Field label="Priority">
        {() => <Segmented label="Priority" value={priority} onChange={setPriority} options={taskPriorities.map((p) => ({ value: p, label: taskPriorityLabel[p] }))} />}
      </Field>
      <Field label="Status">{() => <Segmented label="Status" value={status} onChange={setStatus} options={taskStatuses.map((s) => ({ value: s, label: taskStatusLabel[s] }))} />}</Field>
      <Field label="Notes">{(id) => <Textarea id={id} value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} />}</Field>
      {error && (
        <p className="t-label c-coral" role="alert">
          {error}
        </p>
      )}
      <div className="row-between">
        {task ? (
          <Button variant="danger" onClick={remove} disabled={pending}>
            Delete
          </Button>
        ) : (
          <span />
        )}
        <Button variant="primary" type="submit" disabled={pending}>
          {pending ? "Saving…" : task ? "Save" : "Add task"}
        </Button>
      </div>
    </form>
  );
}

function ProjectForm({ project, onDone }: { project?: Project; onDone: (deleted?: boolean) => void }) {
  const [name, setName] = useState(project?.name ?? "");
  const [area, setArea] = useState<ProjectArea>(project?.area ?? "freelance");
  const [status, setStatus] = useState<ProjectStatus>(project?.status ?? "active");
  const [dueOn, setDueOn] = useState(project?.dueOn ?? "");
  const [currency, setCurrency] = useState<(typeof currencies)[number]>(project?.currency ?? "EGP");
  const [income, setIncome] = useState(project?.incomeMinor ? String(project.incomeMinor / 100) : "");
  const [budget, setBudget] = useState(project?.budgetMinor ? String(project.budgetMinor / 100) : "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    const incomeMinor = income.trim() ? parseAmountToMinor(income) : null;
    const budgetMinor = budget.trim() ? parseAmountToMinor(budget) : null;
    if ((income.trim() && !incomeMinor) || (budget.trim() && !budgetMinor)) return setError("Enter amounts like 30000 or 1,250.50");
    start(async () => {
      const r = await saveProjectAction(project?.id ?? null, { name, area, status, dueOn: dueOn || null, incomeMinor, budgetMinor, currency });
      if (r.ok) onDone();
      else setError(r.error);
    });
  }

  function remove() {
    if (!project || !confirm(`Delete the project “${project.name}”? Its ${project.openTaskCount} open tasks stay, without a project.`)) return;
    start(async () => {
      const r = await deleteProjectAction(project.id);
      if (r.ok) onDone(true);
      else setError(r.error);
    });
  }

  return (
    <form className="stack stack-16" onSubmit={submit}>
      <Field label="Name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} autoFocus placeholder="Silver Screen site" />}</Field>
      <div className="field-row">
        <Field label="Area">
          {(id) => (
            <Select id={id} value={area} onChange={(e) => setArea(e.target.value as ProjectArea)}>
              {projectAreas.map((a) => (
                <option key={a} value={a}>
                  {projectAreaLabel[a]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Status">
          {(id) => (
            <Select id={id} value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus)}>
              {projectStatuses.map((s) => (
                <option key={s} value={s}>
                  {projectStatusLabel[s]}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <Field label="Due (optional)">{(id) => <Input id={id} type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} />}</Field>
      <div className="field-row">
        <Field label="Income" hint="What the project pays you">
          {(id) => <Input id={id} inputMode="decimal" value={income} onChange={(e) => setIncome(e.target.value)} placeholder="30000" />}
        </Field>
        <Field label="Budget" hint="What it may cost you">
          {(id) => <Input id={id} inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="5000" />}
        </Field>
        <Field label="Currency">
          {(id) => (
            <Select id={id} value={currency} onChange={(e) => setCurrency(e.target.value as (typeof currencies)[number])}>
              {currencies.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      {error && (
        <p className="t-label c-coral" role="alert">
          {error}
        </p>
      )}
      <div className="row-between">
        {project ? (
          <Button variant="danger" onClick={remove} disabled={pending}>
            Delete project
          </Button>
        ) : (
          <span />
        )}
        <Button variant="primary" type="submit" disabled={pending}>
          {pending ? "Saving…" : project ? "Save" : "Add project"}
        </Button>
      </div>
    </form>
  );
}
