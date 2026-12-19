import { Suspense } from "react";
import { io } from "next/cache";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { formatMoney } from "@life/domain";
import { sharedView } from "@/lib/share";
import { niceDate } from "../format";
import { PrintButton } from "./print-button";

export const metadata = { title: "Invoice" };

export default function InvoicePage({ params }: PageProps<"/p/[token]/invoice">) {
  return (
    <Suspense fallback={<main className="pv">Loading…</main>}>
      <Invoice params={params} />
    </Suspense>
  );
}

async function Invoice({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  await io();
  const v = await sharedView(token);
  if (!v) notFound();
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const cur = v.project.currency;
  // Only the project's own currency adds up; others are listed by themselves
  const total = v.payments.reduce((s, p) => s + p.amountMinor, 0);
  const paid = v.payments.filter((p) => p.paid).reduce((s, p) => s + p.amountMinor, 0);
  const owner = v.owner ?? "Invoice";
  return (
    <main className="pv">
      <div className="pv-actions">
        <PrintButton />
        <a className="pvbtn" href={`/p/${token}`}>
          Project status
        </a>
      </div>
      <div className="kicker">Invoice</div>
      <h1>{v.project.name}</h1>
      <p className="muted">
        From {owner} · issued {niceDate(v.today)}
      </p>

      <h2>Payments</h2>
      <table>
        <thead>
          <tr>
            <th>Item</th>
            <th>Due</th>
            <th>Status</th>
            <th className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {v.payments.length === 0 ? (
            <tr>
              <td colSpan={4} className="muted">
                No payments planned yet.
              </td>
            </tr>
          ) : null}
          {v.payments.map((p) => (
            <tr key={p.id}>
              <td>
                {p.title}
                {p.milestone ? <div className="muted">Milestone: {p.milestone}</div> : null}
              </td>
              <td>{p.dueOn ? niceDate(p.dueOn) : "—"}</td>
              <td>{p.paid ? <span className="tag">Paid{p.paidOn ? ` ${niceDate(p.paidOn)}` : ""}</span> : <span className="tag open">Due</span>}</td>
              <td className="num">{formatMoney(p.amountMinor, p.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="totals">
        <div>
          <span>Total</span>
          <span className="num">{formatMoney(total, cur)}</span>
        </div>
        <div>
          <span>Paid</span>
          <span className="num">{formatMoney(paid, cur)}</span>
        </div>
        <div className="due">
          <span>Balance due</span>
          <span className="num">{formatMoney(total - paid, cur)}</span>
        </div>
      </div>

      <h2>Milestones</h2>
      <table>
        <tbody>
          {v.milestones.map((m) => (
            <tr key={m.id}>
              <td>{m.title}</td>
              <td className="muted">{m.dueOn ? `Due ${niceDate(m.dueOn)}` : ""}</td>
              <td className="num">{m.done ? <span className="tag">Done{m.doneOn ? ` ${niceDate(m.doneOn)}` : ""}</span> : <span className="tag open">Open</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {v.paymentLink ? (
        <p className="pv-paynow">
          <a className="pvbtn primary" href={v.paymentLink} target="_blank" rel="noopener noreferrer">
            Pay now
          </a>
        </p>
      ) : null}
      {v.paymentDetails ? (
        <>
          <h2>How to pay</h2>
          <pre>{v.paymentDetails}</pre>
        </>
      ) : null}
      {v.paymentLink ? (
        <p className="pv-paylink">
          Pay online: <a href={v.paymentLink} target="_blank" rel="noopener noreferrer">{v.paymentLink}</a>
        </p>
      ) : null}
      <h2>Follow the project</h2>
      <p className="muted">Tasks, milestones and payments are kept up to date at this link:</p>
      <p>
        <a href={`${origin}/p/${token}`}>{`${origin}/p/${token}`}</a>
      </p>
    </main>
  );
}
