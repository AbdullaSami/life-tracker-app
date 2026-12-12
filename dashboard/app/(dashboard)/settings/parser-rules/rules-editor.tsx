"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { GROUP_NAMES, testRule } from "@life/sms-parser";
import { formatMoney, type Bank, type ParserRule, type ParserRuleAction } from "@life/domain";
import { Badge, Button, Empty, Field, Input, LogoChip, PageHeader, Section, Select, Switch, Textarea } from "@/components/ui";
import { deleteRuleAction, previewRuleAction, saveRuleAction } from "../actions";

const actionLabel: Record<ParserRuleAction, string> = { out: "Out", in: "In", transfer: "Transfer", withdrawal: "Cash withdrawal", ignore: "Ignore" };
import { bankChip } from "@/lib/chip";

interface Draft {
  id: string | null;
  bankId: string;
  name: string;
  pattern: string;
  action: ParserRuleAction;
  priority: string;
  enabled: boolean;
}

const fromRule = (r: ParserRule): Draft => ({ id: r.id, bankId: r.bankId, name: r.name, pattern: r.pattern, action: r.action, priority: String(r.priority), enabled: r.enabled });

export function RulesEditor({
  rules,
  banks,
  waitingTotal,
  waitingByBank,
  initialSample,
  initialBankId,
}: {
  rules: ParserRule[];
  banks: Bank[];
  waitingTotal: number;
  waitingByBank: Record<string, number>;
  initialSample?: string;
  initialBankId?: string;
}) {
  const bankById = new Map(banks.map((b) => [b.id, b]));
  const blank = (): Draft => ({ id: null, bankId: initialBankId ?? banks[0]?.id ?? "", name: "", pattern: "", action: "out", priority: "100", enabled: true });
  const [draft, setDraft] = useState<Draft>(() => (initialSample || !rules[0] ? blank() : fromRule(rules[0])));
  const [sample, setSample] = useState(initialSample ?? rules.find((r) => r.id === draft.id)?.sample ?? "");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  // Instant test in the browser with the same parser as the server
  const local = useMemo(() => (draft.pattern && sample ? testRule(draft.pattern, sample) : null), [draft.pattern, sample]);

  // Account, category and summary from the server (debounced)
  const [preview, setPreview] = useState<{ summary: string; accountLabel?: string } | null>(null);
  useEffect(() => {
    if (!draft.pattern || !sample || !local?.ok) return;
    const id = setTimeout(async () => {
      const r = await previewRuleAction({ pattern: draft.pattern, sample, bankId: draft.bankId || undefined, action: draft.action });
      if (r.ok) setPreview({ summary: r.data.summary, accountLabel: r.data.accountLabel });
    }, 350);
    return () => clearTimeout(id);
  }, [draft.pattern, draft.bankId, draft.action, sample, local?.ok]);
  const shownPreview = !draft.pattern || !sample || !local?.ok ? null : preview;

  function save(rerun: boolean) {
    const priority = Number(draft.priority);
    if (!draft.bankId) return setError("Add a bank first (Banks and accounts)");
    if (!Number.isInteger(priority)) return setError("Priority must be a whole number");
    if (local && !local.ok) return setError(`Fix the pattern first: ${local.error}`);
    setError(null);
    start(async () => {
      const input = { bankId: draft.bankId, name: draft.name, pattern: draft.pattern, action: draft.action, priority, enabled: draft.enabled, sample: sample || null };
      const r = await saveRuleAction(draft.id, input, rerun);
      if (!r.ok) return setError(r.error);
      setDraft(fromRule(r.data.rule));
      const rr = r.data.rerun;
      setNotice(
        rr
          ? `Saved. Re-ran ${rr.checked} waiting ${rr.checked === 1 ? "message" : "messages"}: ${rr.parsed} saved as transactions, ${rr.ignored} dropped, ${rr.waiting} still waiting.`
          : "Rule saved.",
      );
    });
  }

  const waitingHere = draft.bankId ? (waitingByBank[draft.bankId] ?? 0) : 0;

  return (
    <>
      <PageHeader
        kicker="How bank messages become transactions"
        title="Parser rules"
        actions={
          <Button
            variant="primary"
            onClick={() => {
              setDraft(blank());
              setNotice(null);
            }}
          >
            Add rule
          </Button>
        }
      />

      {banks.length === 0 ? (
        <div className="panel">
          <Empty>Add a bank with its SMS sender names first (Setup, Banks and accounts). Rules belong to a bank.</Empty>
        </div>
      ) : rules.length === 0 ? (
        <div className="panel">
          <Empty>No rules yet. Paste a bank SMS in the tester below and write a pattern for it.</Empty>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Rule</th>
                <th>Pattern</th>
                <th>Direction</th>
                <th>Priority</th>
                <th>Used</th>
              </tr>
            </thead>
            <tbody>
              {rules.map((r) => {
                const bank = bankById.get(r.bankId);
                return (
                  <tr
                    key={r.id}
                    className="is-clickable"
                    tabIndex={0}
                    aria-selected={draft.id === r.id}
                    style={draft.id === r.id ? { background: "var(--color-nile-tint)" } : undefined}
                    onClick={() => {
                      setDraft(fromRule(r));
                      if (r.sample) setSample(r.sample);
                      setNotice(null);
                    }}
                    onKeyDown={(e) => e.key === "Enter" && setDraft(fromRule(r))}
                  >
                    <td>
                      <div className="cell-main">
                        <LogoChip label={bankChip(bank?.name ?? "?", bank?.smsSenders)} src={bank?.logoUrl} />
                        <div className="stack stack-2">
                          <span>
                            {r.name} {!r.enabled && <Badge>Off</Badge>}
                          </span>
                          <span className="t-label muted">{r.action === "ignore" ? `${bank?.name} · drop, never stored` : `${bank?.name} · sender ${bank?.smsSenders[0] ?? "none"}`}</span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <code>{r.pattern}</code>
                    </td>
                    <td>{actionLabel[r.action]}</td>
                    <td>{r.priority}</td>
                    <td>{r.action === "ignore" ? <Badge>{r.matchCount ? `${r.matchCount} dropped` : "Drops matches"}</Badge> : <Badge tone={r.matchCount ? "nile" : "neutral"}>{r.matchCount} matched</Badge>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {banks.length > 0 && (
        <div className="grid-2">
          <Section title={draft.id ? `Edit rule: ${bankById.get(draft.bankId)?.name ?? ""} ${draft.name}` : "New rule"}>
            <form
              className="panel panel--padded"
              onSubmit={(e) => {
                e.preventDefault();
                save(false);
              }}
            >
              <div className="field-row">
                <Field label="Bank">
                  {(id) => (
                    <Select id={id} value={draft.bankId} onChange={(e) => set({ bankId: e.target.value })}>
                      {banks.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
                <Field label="Name">{(id) => <Input id={id} value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="Card purchase" required />}</Field>
              </div>
              <Field label={`Pattern (named groups: ${GROUP_NAMES.join(", ")})`} hint="A JavaScript regular expression, not case sensitive. Write a group as (?<amount>[\d,.]+).">
                {(id) => <Textarea id={id} value={draft.pattern} onChange={(e) => set({ pattern: e.target.value })} spellCheck={false} required aria-invalid={!!local && !local.ok} />}
              </Field>
              {local && !local.ok && <p className="form-error">Pattern error: {local.error}</p>}
              <div className="grid-2" style={{ gap: 16 }}>
                <Field label="Direction">
                  {(id) => (
                    <Select id={id} value={draft.action} onChange={(e) => set({ action: e.target.value as ParserRuleAction })}>
                      <option value="out">Out (money spent)</option>
                      <option value="in">In (money received)</option>
                      <option value="transfer">Transfer (confirm by hand)</option>
                      <option value="withdrawal">Cash withdrawal (bank → Cash, bank balance from the message)</option>
                      <option value="ignore">Ignore (drop, never stored)</option>
                    </Select>
                  )}
                </Field>
                <Field label="Priority" hint="Lower runs first">
                  {(id) => <Input id={id} value={draft.priority} onChange={(e) => set({ priority: e.target.value })} inputMode="numeric" />}
                </Field>
              </div>
              <label className="row-between">
                <span>On</span>
                <Switch label="Rule on" checked={draft.enabled} onChange={(v) => set({ enabled: v })} />
              </label>
              {error && <p className="form-error">{error}</p>}
              {notice && (
                <p className="t-label c-nile" role="status">
                  {notice}
                </p>
              )}
              <div className="row" style={{ flexWrap: "wrap" }}>
                <Button type="submit" variant="primary" disabled={pending}>
                  Save rule
                </Button>
                {waitingTotal > 0 && (
                  <Button onClick={() => save(true)} disabled={pending}>
                    {`Save and re-run on ${waitingTotal} waiting ${waitingTotal === 1 ? "message" : "messages"}`}
                  </Button>
                )}
                {draft.id && (
                  <Button
                    variant="danger"
                    disabled={pending}
                    onClick={() =>
                      confirm(`Delete the rule "${draft.name}"?`) &&
                      start(async () => {
                        const r = await deleteRuleAction(draft.id!);
                        if (!r.ok) return setError(r.error);
                        setDraft(blank());
                        setNotice("Rule deleted.");
                      })
                    }
                  >
                    Delete
                  </Button>
                )}
              </div>
              {waitingHere > 0 && waitingHere !== waitingTotal && <p className="t-label muted">{waitingHere} of the waiting messages are from this bank.</p>}
            </form>
          </Section>

          <Section title="Test against a message">
            <div className="panel panel--padded">
              <Field label="Sample SMS">{(id) => <Textarea id={id} value={sample} onChange={(e) => setSample(e.target.value)} placeholder="Paste a message from your bank" spellCheck={false} />}</Field>
              {!local ? (
                <Empty>Write a pattern and paste a message to see what it reads.</Empty>
              ) : !local.ok ? null : !local.matched ? (
                <Badge tone="brass">No match: this message would go to the review inbox</Badge>
              ) : (
                <>
                  <div className="panel--list stack">
                    {GROUP_NAMES.filter((g) => local.groups[g] !== undefined).map((g) => (
                      <div className="list-row" key={g}>
                        <span className="list-row__label muted">{g}</span>
                        <span className="t-figure">
                          {g === "last4" && shownPreview?.accountLabel
                            ? shownPreview.accountLabel
                            : g === "amount" && local.fields.amountMinor
                              ? formatMoney(local.fields.amountMinor, local.fields.currency ?? "EGP", { currency: false, decimals: "always" })
                              : local.groups[g]}
                        </span>
                      </div>
                    ))}
                  </div>
                  <Badge tone={shownPreview && !shownPreview.summary.startsWith("Match:") ? "brass" : "nile"}>{shownPreview?.summary ?? "Match"}</Badge>
                </>
              )}
            </div>
          </Section>
        </div>
      )}
    </>
  );
}
