import { schemas } from "@life/domain";
import { route } from "@/lib/api";
import { setRate } from "@/lib/money";

/** { rateToBase: 49.3 }: EGP for 1 unit, from today on. */
export const PUT = route<typeof schemas.exchangeRateInput, never, { currency: string }>({ user: true }, { body: schemas.exchangeRateInput }, ({ params, body }) =>
  setRate(params.currency.toUpperCase(), body),
);
