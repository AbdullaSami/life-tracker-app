"use client";

import { useState, useTransition } from "react";
import type { ContactSite } from "@life/domain";
import { Badge, Button, Drawer, Empty, Field, Input, Switch } from "@/components/ui";
import { deleteContactSiteAction, saveContactSiteAction } from "./actions";

/** Settings > Contact form sites: the domains whose portfolio forms may post messages. */
export function ContactSites({ sites, endpoint }: { sites: ContactSite[]; endpoint: string }) {
  const [editing, setEditing] = useState<{ open: boolean; site?: ContactSite; key: number }>({ open: false, key: 0 });
  const open = (site?: ContactSite) => setEditing((s) => ({ open: true, site, key: s.key + 1 }));
  const close = () => setEditing((s) => ({ ...s, open: false }));

  return (
    <section className="section" aria-labelledby="sites">
      <div className="section-header">
        <h2 className="section-header__title" id="sites">
          Contact form sites
        </h2>
        <Button size="sm" icon="plus" onClick={() => open()}>
          Add site
        </Button>
      </div>
      <div className="table-wrap">
        {sites.length === 0 ? (
          <Empty>No sites yet. Add the domain of your portfolio so its contact form can send messages here.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Domain</th>
                <th>Name</th>
                <th>Spam check</th>
                <th>Messages</th>
                <th className="num" />
              </tr>
            </thead>
            <tbody>
              {sites.map((s) => (
                <tr key={s.id}>
                  <td>{s.domain}</td>
                  <td>{s.name}</td>
                  <td>{s.enabled ? <Badge tone="nile">Turnstile on</Badge> : <Badge>Turned off</Badge>}</td>
                  <td>
                    {s.messagesThisMonth} this month{s.spamThisMonth ? ` · ${s.spamThisMonth} spam blocked` : ""}
                  </td>
                  <td className="num">
                    <Button size="sm" variant="ghost" onClick={() => open(s)}>
                      Edit
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <span className="t-label muted">
        Forms on these sites post JSON to <code>{endpoint}</code> with a Cloudflare Turnstile token (and an empty hidden “website” field).
      </span>
      <Drawer open={editing.open} onClose={close} title={editing.site ? `Edit ${editing.site.domain}` : "Add site"}>
        {editing.open && <SiteForm key={editing.key} site={editing.site} onDone={close} />}
      </Drawer>
    </section>
  );
}

function SiteForm({ site, onDone }: { site?: ContactSite; onDone: () => void }) {
  const [domain, setDomain] = useState(site?.domain ?? "");
  const [name, setName] = useState(site?.name ?? "Portfolio");
  const [enabled, setEnabled] = useState(site?.enabled ?? true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    start(async () => {
      const r = await fn();
      if (r.ok) onDone();
      else setError(r.error);
    });

  return (
    <form
      className="stack stack-16"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveContactSiteAction(site?.id ?? null, { domain, name, enabled }));
      }}
    >
      <Field label="Domain" hint="Without https://. Its subdomains (www.) are allowed too.">
        {(id) => <Input id={id} value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="yourdomain.dev" required autoFocus={!site} />}
      </Field>
      <Field label="Name" hint="Shown on messages: “New message from Sara via Portfolio”.">
        {(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} required />}
      </Field>
      <div className="row-between">
        <span className="t-label">Accept messages from this site</span>
        <Switch checked={enabled} onChange={setEnabled} label="Accept messages from this site" />
      </div>
      {error && <p className="form-error">{error}</p>}
      <div className="row-between">
        {site ? (
          <Button variant="danger" disabled={pending} onClick={() => confirm(`Remove ${site.domain}? Its form stops working; its messages stay.`) && run(() => deleteContactSiteAction(site.id))}>
            Remove
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
