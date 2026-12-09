import "server-only";
import { and, desc, eq, isNull, lte, ne, or } from "drizzle-orm";
import { BASE_CURRENCY, currencies, schemas, todayIn, type Currency, type ExchangeRate, type ExchangeRateInput, type IsoDate } from "@life/domain";
import { getDb, schema } from "@/db";
import { badRequest, HttpError } from "@/lib/api";
import { getSettings } from "@/lib/settings";

const r = schema.exchangeRates;

/**
 * Exchange rates to the base currency (EGP). Stored per day in exchange_rates.
 * The daily cron job fetches them from open.er-api.com (free, no key); a missing rate is also
 * fetched once on demand. A rate you set in Settings ("manual") is never overwritten.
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

const SUPPORTED = currencies.filter((c) => c !== BASE_CURRENCY);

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

/** The latest rate for every supported currency (null when none was ever stored). */
export async function listRates(): Promise<(ExchangeRate | { currency: Currency; rateToBase: null; day: null; source: null })[]> {
  const db = await getDb();
  const rows = await db
    .selectDistinctOn([r.currency], { currency: r.currency, rate: r.rateToBase, day: r.day, source: r.source })
    .from(r)
    .orderBy(r.currency, desc(r.day));
  return SUPPORTED.map((c) => {
    const row = rows.find((x) => x.currency === c);
    return row ? { currency: c, rateToBase: Number(row.rate), day: row.day, source: row.source } : { currency: c, rateToBase: null, day: null, source: null };
  });
}

/** Daily cron (and "Refresh now"): today's rates from open.er-api.com. Keeps a rate you set by hand. */
export async function refreshRates(): Promise<{ updated: number; day: IsoDate }> {
  const day = todayIn((await getSettings()).timezone);
  const fetched = await fetchRates();
  if (!fetched) throw new HttpError(503, "rates_unavailable", "The exchange rate service did not answer. Try again later, or set a rate by hand.");
  const db = await getDb();
  let updated = 0;
  for (const [currency, rate] of Object.entries(fetched)) {
    const done = await db
      .insert(r)
      .values({ currency, day, rateToBase: String(rate), source: "open.er-api.com" })
      .onConflictDoUpdate({ target: [r.currency, r.day], set: { rateToBase: String(rate), source: "open.er-api.com" }, setWhere: or(isNull(r.source), ne(r.source, "manual")) })
      .returning({ currency: r.currency });
    updated += done.length;
  }
  return { updated, day };
}

/** Set today's rate by hand (Settings). Used for new transactions from today on. */
export async function setRate(currency: string, input: ExchangeRateInput): Promise<ExchangeRate> {
  if (!SUPPORTED.includes(currency as Currency)) throw badRequest(`Rates are kept for ${SUPPORTED.join(", ")}`);
  const data = schemas.exchangeRateInput.parse(input);
  const day = todayIn((await getSettings()).timezone);
  const db = await getDb();
  await db
    .insert(r)
    .values({ currency, day, rateToBase: String(data.rateToBase), source: "manual" })
    .onConflictDoUpdate({ target: [r.currency, r.day], set: { rateToBase: String(data.rateToBase), source: "manual" } });
  return { currency: currency as Currency, rateToBase: data.rateToBase, day, source: "manual" };
}

