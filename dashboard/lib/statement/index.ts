import "server-only";
import type { StatementQuery } from "@life/domain";
import { schemas as S } from "@life/domain";
import { statementFileName } from "./build";
import { accountStatement } from "./data";
import { statementPdf } from "./pdf";
import { statementXlsx } from "./xlsx";

export { signStatementLink, readStatementLink, LINK_MINUTES } from "./token";

const TYPES = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const;

/** The statement file as an HTTP response (a download). */
export async function statementResponse(query: StatementQuery, { inline = false } = {}): Promise<Response> {
  const q = S.statementQuery.parse(query);
  const st = await accountStatement(q);
  const body = q.format === "xlsx" ? await statementXlsx(st) : await statementPdf(st);
  const name = statementFileName(st, q.format);
  // A PDF opened from the app shows in the browser (which can share it); everything else downloads.
  const disposition = inline && q.format === "pdf" ? "inline" : "attachment";
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": TYPES[q.format],
      "Content-Disposition": `${disposition}; filename="${name}"`,
      "Cache-Control": "no-store, private",
      "X-Robots-Tag": "noindex",
    },
  });
}
