"use client";

import { useState } from "react";
import type { StatementFormat } from "@life/domain";
import { Button, Drawer, Field, Input, Segmented, Select } from "@/components/ui";
import type { AccountOption } from "@/lib/money/accounts";

/**
 * "Statement" on the Money page: one account or all of them, between two days, as PDF or Excel.
 * The form is a plain GET to /api/v1/statements, which answers with a file download.
 */
export function StatementButton({ accounts, accountId, from, to }: { accounts: AccountOption[]; accountId?: string; from: string; to: string }) {
  const [open, setOpen] = useState(false);
  const [account, setAccount] = useState(accountId ?? "");
  const [range, setRange] = useState({ from, to });
  const [format, setFormat] = useState<StatementFormat>("pdf");
  const valid = !!range.from && !!range.to && range.from <= range.to;

  return (
    <>
      <Button icon="download" onClick={() => setOpen(true)}>
        Statement
      </Button>
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title="Account statement"
        footer={
          <Button variant="primary" type="submit" form="statement-form" icon="download" disabled={!valid}>
            Download {format === "pdf" ? "PDF" : "Excel"}
          </Button>
        }
      >
        <form id="statement-form" className="stack stack-16" method="get" action="/api/v1/statements" onSubmit={() => setOpen(false)}>
          <Field label="Account">
            {(id) => (
              <Select id={id} name={account ? "accountId" : undefined} value={account} onChange={(e) => setAccount(e.target.value)}>
                <option value="">All accounts</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                    {a.archived ? " (archived)" : ""}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="From">{(id) => <Input id={id} type="date" name="from" required value={range.from} max={range.to || undefined} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} />}</Field>
          <Field label="To" hint="The statement starts from the balance at the start of the first day.">
            {(id) => <Input id={id} type="date" name="to" required value={range.to} min={range.from || undefined} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} />}
          </Field>
          <div className="field">
            <span className="field__label">File</span>
            <Segmented
              label="File type"
              value={format}
              onChange={setFormat}
              options={[
                { value: "pdf", label: "PDF" },
                { value: "xlsx", label: "Excel (.xlsx)" },
              ]}
            />
          </div>
          <input type="hidden" name="format" value={format} />
        </form>
      </Drawer>
    </>
  );
}
