import { Suspense } from "react";
import { io } from "next/cache";
import { messageSubject, schemas, shortWhen, type MessageView } from "@life/domain";
import { Empty, MessageRow, PageHeader, Panel } from "@/components/ui";
import { getSettings } from "@/lib/settings";
import { convertDefaults, getMessage, listMessages, messageCounts } from "@/lib/messages";
import { getProject } from "@/lib/tasks";
import { MessageDetail, MessageSearch, MessageTabs } from "./messages-client";

export const metadata = { title: "Messages" };

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

export default function MessagesPage({ searchParams }: PageProps<"/messages">) {
  return (
    <>
      <PageHeader kicker="From your portfolio contact form" title="Messages" actions={
          <Suspense fallback={<div className="input" aria-hidden style={{ width: 240 }} />}>
            <MessageSearch />
          </Suspense>
        } />
      <Suspense fallback={<div className="two-pane" aria-busy="true"><div className="panel" style={{ minHeight: 320 }} /><div className="panel" style={{ minHeight: 320 }} /></div>}>
        <Messages searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/** "Website for a dental clinic · 20–40k EGP" */

async function Messages({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  await io();
  const query = schemas.messageQuery.parse({ view: one(sp.view), q: one(sp.q) });
  const [items, counts, settings] = await Promise.all([listMessages(query), messageCounts(), getSettings()]);
  const id = one(sp.id);
  const selected = id ? await getMessage(id).catch(() => null) : (items[0] ?? null);
  const project = selected?.projectId ? await getProject(selected.projectId) : null;

  const href = (messageId: string) => {
    const p = new URLSearchParams(Object.entries({ view: query.view === "inbox" ? undefined : query.view, q: query.q, id: messageId }).filter(([, v]) => v) as [string, string][]);
    return `/messages?${p}`;
  };
  const empty: Record<MessageView, string> = {
    inbox: query.q ? "No messages match." : "No messages yet. They arrive here from the contact form on your sites (Settings > Contact form sites).",
    projects: "Messages you turn into projects show here.",
    spam: "No spam. Bots that fill the hidden field, and messages full of links, land here.",
  };

  return (
    <div className="two-pane">
      <section className="panel panel--list" aria-label="Messages">
        <div style={{ margin: "10px 0" }}>
          <MessageTabs view={query.view} spam={counts.spam} />
        </div>
        {items.length === 0 ? (
          <Empty>{empty[query.view]}</Empty>
        ) : (
          items.map((m) => (
            <MessageRow
              key={m.id}
              href={href(m.id)}
              name={m.name}
              time={shortWhen(m.createdAt, settings.timezone)}
              subject={messageSubject(m)}
              preview={m.body}
              unread={m.status === "new"}
              selected={m.id === selected?.id}
            />
          ))
        )}
      </section>
      {selected ? (
        <MessageDetail
          key={selected.id}
          message={selected}
          when={shortWhen(selected.createdAt, settings.timezone)}
          projectName={project?.name ?? null}
          defaults={convertDefaults(selected)}
        />
      ) : (
        <Panel padded>
          <Empty>Pick a message to read it.</Empty>
        </Panel>
      )}
    </div>
  );
}
