import { schemas, todayIn } from "@life/domain";
import { route } from "@/lib/api";
import { exportTransactionsCsv } from "@/lib/money";

/** CSV of the transactions matching the same filters as the list (the Money page's "Export CSV"). */
export const GET = route({ user: true, scopes: ["read"] }, { query: schemas.transactionQuery.omit({ cursor: true, limit: true }) }, async ({ query }) => {
  const csv = await exportTransactionsCsv(query);
  const name = `transactions-${query.month ?? todayIn()}.csv`;
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
});
