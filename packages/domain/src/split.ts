import type { OwedClosure, OwedStatus } from "./enums";
import { parseAmountToMinor } from "./money";

/**
 * Splitting a bill you paid between people, you included. Each other person's share is money owed to you; yours
 * is what the bill cost you. Amounts are in the expense's minor units.
 */

/**
 * An equal split between `people` (you included, at least 2): what each other person owes, and your share. Each
 * share is rounded down to a whole unit (1 EGP) when the bill is big enough, and what that leaves over is yours.
 */
export function equalSplit(totalMinor: number, people: number): { eachMinor: number; mineMinor: number } {
  const n = Math.max(2, Math.floor(people));
  const exact = Math.floor(totalMinor / n);
  const each = exact >= 100 ? Math.floor(exact / 100) * 100 : exact;
  return { eachMinor: each, mineMinor: totalMinor - each * (n - 1) };
}

/** Your share: the bill less everyone else's shares (never below zero). */
export function myShare(totalMinor: number, sharesMinor: number[]): number {
  return Math.max(0, totalMinor - sharesMinor.reduce((s, m) => s + m, 0));
}

/** "Omar, Ahmed, Islam", cut to fit the 120 characters a name list can hold. */
export function splitNames(names: string[]): string {
  const all = names.map((n) => n.trim()).filter(Boolean).join(", ");
  return all.length <= 120 ? all : `${all.slice(0, 119)}…`;
}

/**
 * Where one person's share stands. The whole bill settled or forgiven by hand wins; otherwise paid once what they
 * gave back covers their share.
 */
export function shareState(s: { shareMinor: number; paidBackMinor: number; closed: OwedClosure | null }): { status: OwedStatus; remainingMinor: number } {
  if (s.closed) return { status: s.closed, remainingMinor: 0 };
  const rest = Math.max(0, s.shareMinor - Math.max(0, s.paidBackMinor));
  return { status: rest === 0 ? "paid" : "open", remainingMinor: rest };
}

/** One other person in a split being edited: their share as typed. id: an existing share (keeps what they gave back). */
export interface SplitRow {
  id?: string;
  name: string;
  amount: string;
}

const typed = (minor: number) => String(minor / 100);

/** The people already in a split, ready to edit. */
export function rowsFromShares(shares: { id: string; name: string; shareMinor: number }[]): SplitRow[] {
  return shares.map((s) => ({ id: s.id, name: s.name, amount: typed(s.shareMinor) }));
}

/**
 * `people` (you included) splitting the bill equally: the first people-1 rows keep their names, everyone's amount is
 * the equal share. With no total yet, amounts stay as they were.
 */
export function equalRows(rows: SplitRow[], people: number, totalMinor: number | undefined): SplitRow[] {
  const n = Math.min(31, Math.max(2, Math.floor(people) || 2));
  const each = totalMinor ? typed(equalSplit(totalMinor, n).eachMinor) : null;
  return Array.from({ length: n - 1 }, (_, i) => {
    const r = rows[i] ?? { name: "", amount: "" };
    return { ...r, amount: each ?? r.amount };
  });
}

/** What the rows say, ready to save, or what is wrong with them. Your share is what the others leave of the bill. */
export function parseSplitRows(
  rows: SplitRow[],
  totalMinor: number,
  currency: string,
): { people: { id?: string; name: string; shareMinor: number }[]; myShareMinor: number } | { error: string } {
  if (!rows.length) return { error: "Add at least one other person" };
  const people: { id?: string; name: string; shareMinor: number }[] = [];
  for (const [i, r] of rows.entries()) {
    const name = r.name.trim();
    if (!name) return { error: `Write the name of person ${i + 2}` };
    const shareMinor = parseAmountToMinor(r.amount, currency);
    if (!shareMinor || shareMinor <= 0) return { error: `Enter ${name}'s share` };
    people.push({ ...(r.id ? { id: r.id } : {}), name, shareMinor });
  }
  const others = people.reduce((s, p) => s + p.shareMinor, 0);
  if (others > totalMinor) return { error: "The others' shares add up to more than the bill" };
  return { people, myShareMinor: totalMinor - others };
}

/**
 * The people you already have money with, to pick instead of typing again: names split out of "Islam, Ahmed and
 * Omar", the same name once (case and spaces ignored, first spelling kept), the most frequent first.
 */
export function knownPeople(names: (string | null | undefined)[]): string[] {
  const seen = new Map<string, { name: string; count: number; first: number }>();
  let i = 0;
  for (const raw of names) {
    for (const part of (raw ?? "").split(/[,،&]| and | و/)) {
      const name = part.trim().replace(/\s+/g, " ");
      if (!name) continue;
      const key = name.toLowerCase();
      const hit = seen.get(key);
      if (hit) hit.count++;
      else seen.set(key, { name, count: 1, first: i++ });
    }
  }
  return [...seen.values()].sort((a, b) => b.count - a.count || a.first - b.first).map((x) => x.name);
}

/** Add a picked person to "who owes you": the name alone, or after the names already there (once). */
export function addPerson(current: string, name: string): string {
  const have = knownPeople([current]).map((n) => n.toLowerCase());
  if (have.includes(name.toLowerCase())) return current;
  return current.trim() ? `${current.trim().replace(/[,،]$/, "")}, ${name}` : name;
}
