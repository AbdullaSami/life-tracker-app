"use client";

import { useOptimistic, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  apiKeyScopeLabel,
  apiKeyScopes,
  apiKeyScopeUse,
  formatDayMonth,
  formatMinutes,
  keyHint,
  notificationSettings,
  shortWhen,
  type ApiKey,
  type ApiKeyCreated,
  type ApiKeyScope,
  type NotificationModule,
} from "@life/domain";
import { Badge, Button, Drawer, Empty, Field, Input, Switch } from "@/components/ui";
import { cx } from "@/lib/cx";
import { createApiKeyAction, refreshRatesAction, revokeApiKeyAction, setNotificationAction, setRateAction, setStudyGoalAction } from "./actions";

const Section = ({ id, title, action, children }: { id: string; title: string; action?: ReactNode; children: ReactNode }) => (
  <section className="section" aria-labelledby={id}>
    <div className="section-header">
      <h2 className="section-header__title" id={id}>
        {title}
      </h2>
      {action}
    </div>
    {children}
  </section>
);

// ---------- API keys ----------

/** Keys for Apple Shortcuts. A new key is shown once; revoking stops it at once. */
export function ApiKeys({ keys, tz }: { keys: ApiKey[]; tz: string }) {
  const router = useRouter();
  const [open, setOpen] = useState<{ open: boolean; key: number }>({ open: false, key: 0 });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const live = keys.filter((k) => !k.revokedAt);
  const revoked = keys.filter((k) => k.revokedAt);

  function revoke(k: ApiKey) {
    if (!confirm(`Revoke “${k.name}”? Shortcuts using ${keyHint(k.prefix)} stop working at once.`)) return;
    start(async () => {
      const r = await revokeApiKeyAction(k.id);
      setError(r.ok ? null : r.error);
    });
  }

  return (
    <Section
      id="api-keys"
      title="API keys for Shortcuts"
      action={
        <Button size="sm" icon="plus" onClick={() => setOpen((s) => ({ open: true, key: s.key + 1 }))}>
          Create key
        </Button>
      }
    >
      <div className="table-wrap">
        {live.length === 0 ? (
          <Empty>No keys yet. Create one for the Bank SMS Shortcut and one for Log cash expense.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Can</th>
                <th>Key</th>
                <th>Last used</th>
                <th className="num" />
              </tr>
            </thead>
            <tbody>
              {live.map((k) => (
                <tr key={k.id}>
                  <td>{k.name}</td>
                  <td>
                    <span className="row" style={{ gap: 4, flexWrap: "wrap" }}>
                      {k.scopes.map((s) => (
                        <code key={s} title={apiKeyScopeLabel[s]}>
                          {s}
                        </code>
                      ))}
                    </span>
                  </td>
                  <td>
                    <code>{keyHint(k.prefix)}</code>
                  </td>
                  <td>{k.lastUsedAt ? lastUsed(k.lastUsedAt, tz) : <span className="muted">Never</span>}</td>
                  <td className="num">
                    <Button size="sm" variant="ghost" className="btn--danger" disabled={pending} onClick={() => revoke(k)}>
                      Revoke
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {error && <p className="form-error">{error}</p>}
      <span className="t-label muted">
        A new key is shown once. Copy it into the Shortcut&apos;s <code>X-Api-Key</code> header.
        {revoked.length ? ` ${revoked.length} revoked ${revoked.length === 1 ? "key" : "keys"} kept for the record.` : ""}
      </span>
      <Drawer
        open={open.open}
        onClose={() => {
          setOpen((s) => ({ ...s, open: false }));
          router.refresh();
        }}
        title="Create key"
      >
        <NewKeyForm
          key={open.key}
          onClose={() => {
            setOpen((s) => ({ ...s, open: false }));
            router.refresh();
          }}
        />
      </Drawer>
    </Section>
  );
}

/** What to tell an agent so it can use the key: where the API is and what it may do. */
function agentBrief(scopes: readonly string[]): string {
  const base = typeof window === "undefined" ? "" : window.location.origin;
  const lines = [`You work with my Life app at ${base}. Send the key as the X-Api-Key header. Start with GET /api/v1/agent/context.`];
  if (scopes.includes("projects:write")) lines.push("Create a project with its milestones and payments: POST /api/v1/agent/projects. Amounts are in pounds. Add to an existing project: POST /api/v1/agent/projects/<id>/plan.");
  if (scopes.includes("tasks:write")) lines.push("Add tasks: POST /api/v1/agent/tasks.");
  lines.push("Full guide: docs/agent-api.md in the repository.");
  return lines.join("\n");
}

/** "Today, 13:42", "Yesterday", "28 Nov" */
function lastUsed(iso: string, tz: string): string {
  const w = shortWhen(iso, tz);
  return /^\d{1,2}:\d{2}$/.test(w) ? `Today, ${w}` : w;
}

function NewKeyForm({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("Bank SMS Shortcut");
  const [scopes, setScopes] = useState<ApiKeyScope[]>(["ingest:sms"]);
  const [created, setCreated] = useState<ApiKeyCreated | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!scopes.length) return setError("Pick what the key can do.");
    start(async () => {
      const r = await createApiKeyAction({ name, scopes });
      if (r.ok) setCreated(r.data);
      else setError(r.error);
    });
  }

  if (created) {
    return (
      <div className="stack stack-16">
        <p className="t-body">
          Copy this key now. It is not shown again: if you lose it, revoke it and create another.
        </p>
        <code className="secret" aria-label="New API key">
          {created.secret}
        </code>
        <div className="row">
          <Button
            variant="primary"
            onClick={() => {
              void navigator.clipboard.writeText(created.secret).then(() => setCopied(true));
            }}
          >
            {copied ? "Copied" : "Copy key"}
          </Button>
          <Button onClick={onClose}>Done</Button>
        </div>
        <span className="t-label muted">
          In the Shortcut, add a header <code>X-Api-Key</code> with this value to the “Get contents of URL” action.
        </span>
        {(created.scopes.includes("projects:write") || created.scopes.includes("tasks:write")) && (
          <div className="stack stack-8">
            <span className="t-label muted">For an AI agent, give it this brief together with the key:</span>
            <code className="secret" style={{ whiteSpace: "pre-wrap" }}>
              {agentBrief(created.scopes)}
            </code>
            <div className="row">
              <Button
                onClick={() => {
                  void navigator.clipboard.writeText(`${agentBrief(created.scopes)}\n\nX-Api-Key: ${created.secret}`).then(() => setCopiedPrompt(true));
                }}
              >
                {copiedPrompt ? "Copied" : "Copy brief with key"}
              </Button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <form className="stack stack-16" onSubmit={submit}>
      <Field label="Name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} autoFocus />}</Field>
      <div className="row">
        <Button
          size="sm"
          onClick={() => {
            setName("Claude agent");
            setScopes(["projects:write", "tasks:write"]);
          }}
        >
          Preset: AI agent
        </Button>
        <span className="t-label muted">Creates projects, milestones, payments and tasks. It cannot read your money.</span>
      </div>
      <fieldset className="stack stack-8" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="field__label">It can</legend>
        {apiKeyScopes.map((s) => (
          <label key={s} className="row" style={{ gap: 8, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={scopes.includes(s)}
              onChange={(e) => {
                const next = e.target.checked ? [...scopes, s] : scopes.filter((x) => x !== s);
                // Keep the suggested name in step while you have not typed your own
                if (Object.values(apiKeyScopeUse).some((u) => name === `${u} Shortcut`) && next.length === 1) setName(`${apiKeyScopeUse[next[0]!]} Shortcut`);
                setScopes(next);
              }}
            />
            <span className="t-body">
              <code>{s}</code> <span className="muted">· {apiKeyScopeLabel[s]}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {error && <p className="form-error">{error}</p>}
      <div className="row-between">
        <span />
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Creating…" : "Create key"}
        </Button>
      </div>
    </form>
  );
}

// ---------- Notifications ----------

/** One switch per module that sends pushes to the iPhone. */
export function Notifications({ notifications, devices }: { notifications: Record<NotificationModule, boolean>; devices: number }) {
  const [state, setOptimistic] = useOptimistic(notifications, (s, m: { module: NotificationModule; on: boolean }) => ({ ...s, [m.module]: m.on }));
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();

  function set(module: NotificationModule, on: boolean) {
    start(async () => {
      setOptimistic({ module, on });
      const r = await setNotificationAction(module, on);
      setError(r.ok ? null : r.error);
    });
  }

  return (
    <Section id="notifications" title="Notifications">
      <div className="panel panel--list">
        {notificationSettings.map((n) => (
          <div key={n.module} className="list-row">
            <span className="list-row__label">
              {n.label}
              <span className="t-label muted" style={{ display: "block" }}>
                {n.detail}
              </span>
            </span>
            <Switch checked={state[n.module] !== false} onChange={(on) => set(n.module, on)} label={n.label} />
          </div>
        ))}
      </div>
      {error && <p className="form-error">{error}</p>}
      <span className="t-label muted">
        {devices ? `Sent to ${devices === 1 ? "your iPhone" : `${devices} devices`}.` : "No iPhone registered yet: open the iOS app and allow notifications."}
      </span>
    </Section>
  );
}

// ---------- Money ----------

type Rate = { currency: string; rateToBase: number | null; day: string | null; source: string | null };

/** Base currency (fixed: EGP), exchange rates (daily, or set by hand), month start. */
export function MoneySettings({ baseCurrency, rates }: { baseCurrency: string; rates: Rate[] }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const fresh = rates.filter((r) => r.rateToBase);
  const latest = fresh.map((r) => r.day!).sort().at(-1);

  function refresh() {
    start(async () => {
      const r = await refreshRatesAction();
      setMessage(r.ok ? { ok: true, text: `Updated ${r.data.updated} rates` } : { ok: false, text: r.error });
    });
  }

  function save(e: FormEvent, currency: string) {
    e.preventDefault();
    const n = Number(value.replace(",", "."));
    if (!(n > 0)) return setMessage({ ok: false, text: "Enter how many EGP one unit costs, for example 49.30." });
    start(async () => {
      const r = await setRateAction(currency, n);
      setMessage(r.ok ? { ok: true, text: `${currency} set to ${n} ${baseCurrency}` } : { ok: false, text: r.error });
      if (r.ok) setEditing(null);
    });
  }

  return (
    <Section
      id="money"
      title="Money"
      action={
        <Button size="sm" variant="ghost" onClick={refresh} disabled={pending}>
          Refresh rates
        </Button>
      }
    >
      <div className="panel panel--list">
        <div className="list-row">
          <span className="list-row__label">Base currency</span>
          <span className="t-body-m">{baseCurrency}</span>
        </div>
        <div className="list-row">
          <span className="list-row__label">
            Exchange rates
            <span className="t-label muted" style={{ display: "block" }}>
              {latest ? `Updated daily · last ${formatDayMonth(latest)}` : "Fetched daily by the cron job"}. {baseCurrency} for 1 unit; new transactions use the rate of their day.
            </span>
          </span>
        </div>
        {rates.map((r) => (
          <div key={r.currency} className="list-row">
            <span className="list-row__label">{r.currency}</span>
            {editing === r.currency ? (
              <form className="row" onSubmit={(e) => save(e, r.currency)}>
                <Input aria-label={`${baseCurrency} for 1 ${r.currency}`} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} style={{ width: 120 }} autoFocus />
                <Button size="sm" variant="primary" type="submit" disabled={pending}>
                  Save
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
              </form>
            ) : (
              <>
                <span className="t-figure">{r.rateToBase ? r.rateToBase.toFixed(r.rateToBase < 1 ? 4 : 2) : "—"}</span>
                {r.source === "manual" ? <Badge tone="brass">Set by hand</Badge> : null}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setEditing(r.currency);
                    setValue(r.rateToBase ? r.rateToBase.toFixed(2) : "");
                    setMessage(null);
                  }}
                >
                  Edit
                </Button>
              </>
            )}
          </div>
        ))}
        <div className="list-row">
          <span className="list-row__label">Month starts on</span>
          <span className="t-body">1st</span>
        </div>
      </div>
      {message && (
        <p className={cx("t-label", message.ok ? "c-nile" : "c-coral")} role="status">
          {message.text}
        </p>
      )}
    </Section>
  );
}

// ---------- Learning goal ----------

export function StudyGoal({ minutes }: { minutes: number }) {
  const [hours, setHours] = useState(String(minutes / 60));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    const h = Number(hours.replace(",", "."));
    if (!(h >= 0 && h <= 100)) return setMessage({ ok: false, text: "Between 0 and 100 hours." });
    start(async () => {
      const r = await setStudyGoalAction(Math.round(h * 60));
      setMessage(r.ok ? { ok: true, text: h ? `Goal: ${formatMinutes(Math.round(h * 60))} a week` : "No weekly goal (no learning nudges)" } : { ok: false, text: r.error });
    });
  }

  return (
    <Section id="learning-goal" title="Learning">
      <form className="panel panel--list" onSubmit={submit}>
        <div className="list-row">
          <label className="list-row__label" htmlFor="goal">
            Weekly study goal (hours)
            <span className="t-label muted" style={{ display: "block" }}>
              The learning nudge stops once the week reaches it. 0 turns the goal off.
            </span>
          </label>
          <Input id="goal" inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} style={{ width: 90 }} />
          <Button size="sm" type="submit" disabled={pending}>
            Save
          </Button>
        </div>
      </form>
      {message && (
        <p className={cx("t-label", message.ok ? "c-nile" : "c-coral")} role="status">
          {message.text}
        </p>
      )}
    </Section>
  );
}

// ---------- Export ----------

export function ExportData() {
  return (
    <Section id="export" title="Export all data">
      <div className="panel panel--list">
        <div className="list-row">
          <span className="list-row__label">
            Everything as one JSON file
            <span className="t-label muted" style={{ display: "block" }}>
              Money, subscriptions, messages, tasks, learning, work days and reminders. Key secrets and push tokens are left out.
            </span>
          </span>
          <a className="btn" href="/api/v1/export" download>
            Download JSON
          </a>
        </div>
      </div>
    </Section>
  );
}
