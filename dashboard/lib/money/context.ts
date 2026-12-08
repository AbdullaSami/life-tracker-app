import "server-only";
import { todayIn, monthStart, type IsoDate } from "@life/domain";
import { getSettings } from "@/lib/settings";

/** Today's date and month in your timezone (Africa/Cairo by default). */
export async function moneyContext(): Promise<{ today: IsoDate; month: IsoDate; timezone: string; baseCurrency: string; expectedIncomeMinor: number }> {
  const s = await getSettings();
  const today = todayIn(s.timezone);
  return { today, month: monthStart(today), timezone: s.timezone, baseCurrency: s.baseCurrency, expectedIncomeMinor: s.expectedMonthlyIncomeMinor };
}
