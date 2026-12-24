import { formatTime, todayIn, type AccountKind, type Direction } from "@life/domain";

/**
 * Account statement math (كشف حساب), free of the database so it can be tested on its own.
 *
 * Balances follow the accounts list (lib/money/accounts.ts): opening balance, + money in, − money out,
 * − a transfer on the account it leaves, + the same amount on the account it reaches.
 * Every account gets its own section, so a transfer between two of them shows as "out" on one and "in" on the other.
 */

export type StatementAccount = {
  id: string;
  name: string;
  kind: AccountKind;
  currency: string;
  bank: string | null;
  last4: string | null;
  openingBalanceMinor: number;
  archived: boolean;
};

export type StatementTransaction = {
  id: string;
  accountId: string;
  transferAccountId: string | null;
  direction: Direction;
  amountMinor: number;
  occurredAt: Date;
  merchant: string | null;
  note: string | null;
  category: string | null;
};

export type StatementLine = {
  id: string;
  /** Day in your timezone, YYYY-MM-DD */
  date: string;
  /** HH:MM in your timezone */
  time: string;
  description: string;
  category: string;
  note: string | null;
  inMinor: number;
  outMinor: number;
  /** Balance after this line */
  balanceMinor: number;
};

export type StatementSection = {
  account: StatementAccount;
  openingMinor: number;
  inMinor: number;
  outMinor: number;
  closingMinor: number;
  lines: StatementLine[];
};

export type Statement = {
  from: string;
  to: string;
  timezone: string;
  generatedAt: Date;
  /** One account was asked for (else every account) */
  single: boolean;
  sections: StatementSection[];
};

export type BuildInput = {
  accounts: StatementAccount[];
  /** May include rows outside the range: older ones make the opening balance, later ones are ignored. */
  transactions: StatementTransaction[];
  from: string;
  to: string;
  timezone: string;
  accountId?: string;
  /** Names of every account, for "Transfer to …" (defaults to the accounts above). */
  accountNames?: Map<string, string>;
  now?: Date;
};

/** What a transaction does to one account's balance: money in and money out (both ≥ 0). */
export function effectOn(tx: StatementTransaction, accountId: string): { inMinor: number; outMinor: number } {
  let inMinor = 0;
  let outMinor = 0;
  if (tx.accountId === accountId) {
    if (tx.direction === "in") inMinor += tx.amountMinor;
    else outMinor += tx.amountMinor;
  }
  if (tx.direction === "transfer" && tx.transferAccountId === accountId) inMinor += tx.amountMinor;
  return { inMinor, outMinor };
}

function describe(tx: StatementTransaction, accountId: string, names: Map<string, string>): string {
  if (tx.direction !== "transfer") return tx.merchant || tx.note || (tx.direction === "in" ? "Money in" : "Money out");
  const leaving = tx.accountId === accountId;
  const other = names.get((leaving ? tx.transferAccountId : tx.accountId) ?? "") ?? "another account";
  const label = leaving ? `Transfer to ${other}` : `Transfer from ${other}`;
  return tx.merchant ? `${label} · ${tx.merchant}` : label;
}

export function buildStatement(input: BuildInput): Statement {
  const { from, to, timezone } = input;
  const names = input.accountNames ?? new Map(input.accounts.map((a) => [a.id, a.name]));
  const dayOf = (d: Date) => todayIn(timezone, d);
  const ordered = [...input.transactions].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime() || a.id.localeCompare(b.id));
  const touches = (tx: StatementTransaction, id: string) => tx.accountId === id || (tx.direction === "transfer" && tx.transferAccountId === id);

  const chosen = input.accountId ? input.accounts.filter((a) => a.id === input.accountId) : input.accounts;
  const sections: StatementSection[] = [];
  for (const account of chosen) {
    let balance = account.openingBalanceMinor;
    let inTotal = 0;
    let outTotal = 0;
    let opening = balance;
    let openingFixed = false;
    const lines: StatementLine[] = [];
    for (const tx of ordered) {
      if (!touches(tx, account.id)) continue;
      const day = dayOf(tx.occurredAt);
      if (day > to) break;
      const { inMinor, outMinor } = effectOn(tx, account.id);
      if (day < from) {
        balance += inMinor - outMinor;
        continue;
      }
      if (!openingFixed) {
        opening = balance;
        openingFixed = true;
      }
      balance += inMinor - outMinor;
      inTotal += inMinor;
      outTotal += outMinor;
      const description = describe(tx, account.id, names);
      lines.push({
        id: tx.id,
        date: day,
        time: formatTime(tx.occurredAt.toISOString(), timezone),
        description,
        category: tx.direction === "transfer" ? "Transfer" : (tx.category ?? "Uncategorised"),
        note: tx.note && tx.note !== description ? tx.note : null,
        inMinor,
        outMinor,
        balanceMinor: balance,
      });
    }
    if (!openingFixed) opening = balance;
    // A whole-statement list leaves out archived accounts that did nothing and hold nothing.
    if (!input.accountId && account.archived && lines.length === 0 && opening === 0) continue;
    sections.push({ account, openingMinor: opening, inMinor: inTotal, outMinor: outTotal, closingMinor: balance, lines });
  }
  return { from, to, timezone, generatedAt: input.now ?? new Date(), single: !!input.accountId, sections };
}

/** Totals per currency across sections (accounts in different currencies are never added together). */
export function totalsByCurrency(sections: StatementSection[]) {
  const byCur = new Map<string, { currency: string; openingMinor: number; inMinor: number; outMinor: number; closingMinor: number }>();
  for (const s of sections) {
    const t = byCur.get(s.account.currency) ?? { currency: s.account.currency, openingMinor: 0, inMinor: 0, outMinor: 0, closingMinor: 0 };
    t.openingMinor += s.openingMinor;
    t.inMinor += s.inMinor;
    t.outMinor += s.outMinor;
    t.closingMinor += s.closingMinor;
    byCur.set(t.currency, t);
  }
  return [...byCur.values()];
}

/** "statement-cib-2026-12-01-to-2026-12-24" (ASCII only, safe in a download name) */
export function statementFileName(st: Statement, ext: string): string {
  const who = st.single ? st.sections[0]?.account.name ?? "account" : "all-accounts";
  const slug = who.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "account";
  return `statement-${slug}-${st.from}-to-${st.to}.${ext}`;
}
