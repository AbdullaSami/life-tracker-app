import "server-only";
import { and, desc, eq, lte } from "drizzle-orm";
import { BASE_CURRENCY, type IsoDate } from "@life/domain";
import { getDb, schema } from "@/db";
import { badRequest } from "@/lib/api";

/**
 * Exchange rates to the base currency (EGP). Stored per day in exchange_rates.
 * The daily cron job (phase 8) fills them; until then a missing rate is fetched once from
 * open.er-api.com (free, no key) and stored. You can always override a rate in Settings.
 */
export async function rateToBase(currency: string, day: IsoDate): Promise<number> {
  if (currency === BASE_CURRENCY) return 1;
  const db = await getDb();
  const [row] = await db
    .select({ rate: schema.exchangeRates.rateToBase })
    .from(schema.exchangeRates)
    .where(and(eq(schema.exchangeRates.currency, currency), lte(schema.exchangeRates.day, day)))
    .orderBy(desc(schema.exchangeRates.day))
    .limit(1);
  if (row) return Number(row.rate);

  const fetched = await fetchRates();
  const rate = fetched?.[currency];
  if (!rate) throw badRequest(`No exchange rate for ${currency}. Add one in Settings.`);
  await db
    .insert(schema.exchangeRates)
    .values(Object.entries(fetched).map(([c, r]) => ({ currency: c, day, rateToBase: String(r), source: "open.er-api.com" })))
    .onConflictDoNothing();
  return rate;
}

/** Amount in base-currency minor units. */
export async function toBaseMinor(amountMinor: number, currency: string, day: IsoDate): Promise<number> {
  return Math.round(amountMinor * (await rateToBase(currency, day)));
}

const SUPPORTED = ["USD", "EUR", "SAR", "AED", "GBP"];

/** { USD: 49.1, ... } = EGP per unit, or null when the service is unreachable. */
async function fetchRates(): Promise<Record<string, number> | null> {
  try {
    const res = await fetch(`https://open.er-api.com/v6/latest/${BASE_CURRENCY}`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const json = (await res.json()) as { rates?: Record<string, number> };
    if (!json.rates) return null;
    const out: Record<string, number> = {};
    for (const c of SUPPORTED) {
      const perBase = json.rates[c];
      if (perBase) out[c] = 1 / perBase;
    }
    return out;
  } catch {
    return null;
  }
}
