import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Project", robots: { index: false, follow: false } };

const css = `
.pv-root{background:#fff;color:#1b1b1f;color-scheme:light;min-height:100vh}
.pv{max-width:960px;margin:0 auto;padding:32px 20px 64px;color:#1b1b1f;font:15px/1.5 var(--font-plex),system-ui,sans-serif}
.pv h1{font-size:28px;margin:0 0 4px}.pv h2{font-size:17px;margin:32px 0 12px}
.pv .muted{color:#6b6b73}.pv .kicker{font-size:13px;color:#6b6b73;text-transform:uppercase;letter-spacing:.06em}
.pv table{width:100%;border-collapse:collapse}.pv th,.pv td{padding:10px 8px;border-bottom:1px solid #e4e4e8;text-align:left;vertical-align:top}
.pv th{font-size:12px;color:#6b6b73;text-transform:uppercase;letter-spacing:.05em;font-weight:500}.pv .num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.pv .cols{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}.pv .col{background:#f5f5f7;border-radius:10px;padding:12px}
.pv .col h3{font-size:14px;margin:0 0 8px;display:flex;justify-content:space-between}.pv .card{background:#fff;border:1px solid #e4e4e8;border-radius:8px;padding:8px 10px;margin-bottom:8px}
.pv .tag{display:inline-block;font-size:12px;padding:1px 8px;border-radius:99px;background:#e8f3ef;color:#0e6b5c}.pv .tag.open{background:#f1efe6;color:#7a6422}
.pv .pvbtn{display:inline-block;border:1px solid #c9c9d0;border-radius:8px;padding:8px 14px;background:#fff;color:inherit;text-decoration:none;font:inherit;cursor:pointer}
.pv .pvbtn.primary{background:#0e6b5c;border-color:#0e6b5c;color:#fff}.pv .pv-actions{display:flex;gap:8px;margin:16px 0}
.pv .totals{margin-left:auto;width:min(320px,100%);margin-top:16px}.pv .totals div{display:flex;justify-content:space-between;padding:4px 8px}.pv .totals .due{font-weight:600;border-top:2px solid #1b1b1f;margin-top:4px;padding-top:8px}
.pv pre{white-space:pre-wrap;font:inherit;margin:0}
@media(max-width:720px){.pv .cols{grid-template-columns:1fr}}
.pv .pv-paynow{margin:32px 0 0}.pv .pv-paynow+h2{margin-top:16px}.pv .pv-paylink{margin-top:16px;word-break:break-all}.pv a{color:#0e6b5c}
@media print{.pv .pv-paynow{display:none}.pv-root{background:#fff}.pv{padding:0;max-width:none}.pv .pv-actions{display:none}.pv .col,.pv .card{break-inside:avoid}}
`;

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <style>{css}</style>
      <div className="pv-root">{children}</div>
    </>
  );
}
