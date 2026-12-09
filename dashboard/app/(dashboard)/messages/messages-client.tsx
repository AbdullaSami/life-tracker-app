"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { messageSentFrom, projectAreas, replyMailto, type ContactMessage, type ConvertMessageInput, type MessageView, type ProjectArea } from "@life/domain";
import { Badge, Button, Drawer, Field, Input, LogoChip, Segmented, Select, initials } from "@/components/ui";
import { useSetParams } from "../money/toolbar";
import { convertMessageAction, markReadAction, setMessageStatusAction } from "./actions";

export function MessageSearch() {
  const params = useSearchParams();
  const setParams = useSetParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  useEffect(() => {
    if (q === (params.get("q") ?? "")) return;
    const t = setTimeout(() => setParams({ q: q || null, id: null }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  return <Input search placeholder="Search messages" aria-label="Search messages" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 260 }} />;
}

export function MessageTabs({ view, spam }: { view: MessageView; spam: number }) {
  const setParams = useSetParams();
  return (
    <Segmented
      label="Show"
      value={view}
      onChange={(v) => setParams({ view: v === "inbox" ? null : v, id: null })}
      options={[
        { value: "inbox", label: "Inbox" },
        { value: "projects", label: "Projects" },
        { value: "spam", label: spam ? `Spam (${spam})` : "Spam" },
      ]}
    />
  );
}

const AREA_LABEL: Record<ProjectArea, string> = { work: "Work", freelance: "Freelance", personal: "Personal", learning: "Learning" };

export function MessageDetail({
  message,
  when,
  projectName,
  defaults,
}: {
  message: ContactMessage;
  when: string;
  projectName: string | null;
  defaults: ConvertMessageInput;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [converting, setConverting] = useState(false);

  // Opening a new message marks it read.
  useEffect(() => {
    if (message.status === "new") void markReadAction(message.id);
  }, [message.id, message.status]);

  const setStatus = (status: ContactMessage["status"]) =>
    start(async () => {
      const r = await setMessageStatusAction(message.id, status);
      setError(r.ok ? null : r.error);
    });

  const mailto = replyMailto(message);
  const spam = message.status === "spam";
  const facts = [
    { label: "Project type", value: message.projectType },
    { label: "Budget", value: message.budget },
    { label: "Company", value: message.company },
  ].filter((f) => f.value);
  const sentFrom = messageSentFrom(message);

  return (
    <article className="panel panel--padded" aria-labelledby="msg">
      <div className="row-between" style={{ flexWrap: "wrap" }}>
        <div className="row">
          <LogoChip large label={initials(message.name)} tone={message.status === "new" ? "nile" : "neutral"} />
          <div className="stack stack-2">
            <h2 className="t-section" id="msg">
              {message.name}
            </h2>
            <span className="t-label muted">
              {message.email} · {/^\d/.test(when) ? `today ${when}` : when} · {sentFrom}
            </span>
          </div>
        </div>
        <div className="row">
          {!spam && (
            <a className="btn btn--primary" href={mailto} onClick={() => message.status !== "replied" && setStatus("replied")}>
              Reply by email
            </a>
          )}
          {!spam && !message.projectId && (
            <Button icon="folder" onClick={() => setConverting(true)} disabled={pending}>
              Turn into project
            </Button>
          )}
          <Button variant="ghost" className={spam ? undefined : "btn--danger"} onClick={() => setStatus(spam ? "read" : "spam")} disabled={pending}>
            {spam ? "Not spam" : "Spam"}
          </Button>
        </div>
      </div>

      {message.projectId && (
        <div className="row">
          <Badge tone="nile">Project</Badge>
          <span className="t-label">
            Turned into <Link href="/tasks">{projectName ?? "a project"}</Link>
          </span>
        </div>
      )}
      {message.status === "replied" && <Badge tone="lapis">Replied</Badge>}

      {facts.length > 0 && (
        <div className="stats" style={{ gridTemplateColumns: `repeat(${facts.length}, 1fr)` }}>
          {facts.map((f) => (
            <div className="stat" key={f.label} style={{ background: "var(--color-bg)" }}>
              <span className="stat__label">{f.label}</span>
              <span className="t-body-m">{f.value}</span>
            </div>
          ))}
        </div>
      )}
      <p className="t-body" style={{ maxWidth: "68ch", whiteSpace: "pre-wrap" }}>
        {message.body}
      </p>
      {error && <p className="form-error">{error}</p>}

      <Drawer open={converting} onClose={() => setConverting(false)} title="Turn into a project">
        {converting && <ConvertForm id={message.id} defaults={defaults} onDone={() => setConverting(false)} />}
      </Drawer>
    </article>
  );
}

function ConvertForm({ id, defaults, onDone }: { id: string; defaults: ConvertMessageInput; onDone: () => void }) {
  const [projectName, setProjectName] = useState(defaults.projectName);
  const [area, setArea] = useState<ProjectArea>(defaults.area ?? "freelance");
  const [firstTaskTitle, setFirstTaskTitle] = useState(defaults.firstTaskTitle);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="stack stack-16"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await convertMessageAction(id, { projectName, area, firstTaskTitle });
          if (r.ok) onDone();
          else setError(r.error);
        });
      }}
    >
      <Field label="Project name">{(fid) => <Input id={fid} value={projectName} onChange={(e) => setProjectName(e.target.value)} required autoFocus />}</Field>
      <Field label="Area">
        {(fid) => (
          <Select id={fid} value={area} onChange={(e) => setArea(e.target.value as ProjectArea)}>
            {projectAreas.map((a) => (
              <option key={a} value={a}>
                {AREA_LABEL[a]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="First task" hint="Due today, high priority.">
        {(fid) => <Input id={fid} value={firstTaskTitle} onChange={(e) => setFirstTaskTitle(e.target.value)} required />}
      </Field>
      {error && <p className="form-error">{error}</p>}
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? "Creating…" : "Create project and task"}
      </Button>
    </form>
  );
}
