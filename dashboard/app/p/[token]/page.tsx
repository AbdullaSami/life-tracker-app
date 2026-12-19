import { Suspense } from "react";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import { formatMoney } from "@life/domain";
import { sharedView } from "@/lib/share";
import { niceDate } from "./format";

export const metadata = { title: "Project status" };

export default function SharedProjectPage({ params }: PageProps<"/p/[token]">) {
  return (
    <Suspense fallback={<main className="pv">Loading…</main>}>
      <Shared params={params} />
    </Suspense>
  );
}

async function Shared({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  await io();
  const v = await sharedView(token);
  if (!v) notFound();
  const columns = [
    { label: "To do", items: v.board.todo },
    { label: "Doing", items: v.board.doing },
    { label: "Done this week", items: v.board.done },
  ];
  const doneMilestones = v.milestones.filter((m) => m.done);
  const paid = v.payments.filter((p) => p.paid);
  return (
    <main className="pv">
      <div className="kicker">{v.owner ? `Project by ${v.owner}` : "Project status"}</div>
      <h1>{v.project.name}</h1>
      <p className="muted">Updated {niceDate(v.today)}{v.project.dueOn ? ` · due ${niceDate(v.project.dueOn)}` : ""}</p>
      <div className="pv-actions">
        {v.paymentLink ? (
          <a className="pvbtn primary" href={v.paymentLink} target="_blank" rel="noopener noreferrer">
            Pay now
          </a>
        ) : null}
        <a className="pvbtn" href={`/p/${token}/invoice`}>
          View invoice
        </a>
      </div>

      <h2>Tasks</h2>
      <div className="cols">
        {columns.map((c) => (
          <section key={c.label} className="col" aria-label={c.label}>
            <h3>
              <span>{c.label}</span>
              <span className="muted">{c.items.length}</span>
            </h3>
            {c.items.length === 0 ? <span className="muted">Nothing here</span> : null}
            {c.items.map((t) => (
              <div key={t.id} className="card">
                {t.title}
                {t.milestone ? <div className="muted">{t.milestone}</div> : null}
                {t.dueAt && c.label !== "Done this week" ? <div className="muted">Due {niceDate(t.dueAt.slice(0, 10))}</div> : null}
              </div>
            ))}
          </section>
        ))}
      </div>

      <h2>Milestones done</h2>
      {doneMilestones.length === 0 ? (
        <p className="muted">None yet.</p>
      ) : (
        <table>
          <tbody>
            {doneMilestones.map((m) => (
              <tr key={m.id}>
                <td>{m.title}</td>
                <td className="num muted">{m.doneOn ? niceDate(m.doneOn) : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>Payments received</h2>
      {paid.length === 0 ? (
        <p className="muted">None yet.</p>
      ) : (
        <table>
          <tbody>
            {paid.map((p) => (
              <tr key={p.id}>
                <td>
                  {p.title}
                  {p.milestone ? <div className="muted">{p.milestone}</div> : null}
                </td>
                <td className="muted">{p.paidOn ? niceDate(p.paidOn) : ""}</td>
                <td className="num">{formatMoney(p.amountMinor, p.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
