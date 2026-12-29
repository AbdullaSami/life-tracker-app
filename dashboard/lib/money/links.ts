import { sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { schema } from "@/db";

/**
 * A link to a loan (debt_id) or to the expense an income settles can cover only part of a transaction
 * (link_amount_minor): an InstaPay of 2,000 of which 1,500 paid back a loan. These give that part, and the rest,
 * in the base currency, at the transaction's own rate.
 */
type Tx = Record<"linkAmountMinor" | "baseAmountMinor" | "amountMinor" | "debtId", SQLWrapper>;

/** The part the link covers, in the base currency (all of it when link_amount_minor is null). */
export const linkedBase = (t: Tx = schema.transactions): SQL =>
  sql`(case when ${t.linkAmountMinor} is null then ${t.baseAmountMinor} else round(${t.baseAmountMinor}::numeric * ${t.linkAmountMinor} / ${t.amountMinor})::bigint end)`;

/**
 * What still counts as income, spending or saved once the loan's part is taken out: all of it with no loan,
 * nothing for money borrowed or paid back in full, the rest when only part of it went to the loan.
 */
export const outsideLoanBase = (t: Tx = schema.transactions): SQL => sql`(case when ${t.debtId} is null then ${t.baseAmountMinor} else ${t.baseAmountMinor} - ${linkedBase(t)} end)`;

/** The part of an amount a link covers: null (all of it) when it is all of it or more. */
export const linkPart = (amountMinor: number, totalMinor: number): number | null => (amountMinor >= totalMinor ? null : amountMinor);
