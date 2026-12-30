import { expenseLabel, formatMoney, type Account, type Transaction } from '@life/domain';
import { ActionSheetIOS } from '@/lib/dialogs';
import { Button, Field, Input, Text } from '@/components/ui';

/** "InstaPay Omar · 1,500 EGP · 3 Sep · from Bank · InstaPay" */
export function recordedLabel(tx: Transaction, accounts: Account[]): string {
  const account = accounts.find((a) => a.id === tx.accountId)?.name;
  const free = tx.linkFreeMinor != null && tx.linkFreeMinor < tx.amountMinor ? `${formatMoney(tx.linkFreeMinor, tx.currency)} still free` : null;
  return [expenseLabel(tx), account ? `${tx.direction === 'in' ? 'into' : 'from'} ${account}` : null, tx.instapay ? 'InstaPay' : null, free].filter(Boolean).join(' · ');
}

/** What a picked transaction should count for by default: all of it, or what is still left when that is less. */
export const defaultPart = (tx: Transaction, leftMinor: number, sameCurrency: boolean) =>
  String((sameCurrency && leftMinor > 0 ? Math.min(leftMinor, freeMinor(tx)) : freeMinor(tx)) / 100);

/** How much of a transaction can still be linked: what other expenses don't already take. */
export const freeMinor = (tx: Transaction) => tx.linkFreeMinor ?? tx.amountMinor;

/** Pick money already recorded (from a bank message or by hand) and how much of it counts. No new money is added. */
export function RecordedMoneyFields({
  list,
  loading,
  error,
  accounts,
  picked,
  onPick,
  amount,
  onAmount,
  leftMinor,
  currency,
  kind,
}: {
  list: Transaction[] | undefined;
  loading: boolean;
  error: string | null;
  accounts: Account[];
  picked: Transaction | null;
  onPick: (tx: Transaction) => void;
  amount: string;
  onAmount: (v: string) => void;
  leftMinor: number;
  currency: string;
  kind: 'out' | 'in';
}) {
  if (loading) return <Text tone="muted">Loading money already recorded…</Text>;
  if (error) return <Text tone="coral">{error}</Text>;
  if (!list?.length) return <Text tone="muted">{kind === 'out' ? `No money out in ${currency} is free to link.` : 'No money in is free to link.'} Record it by hand instead.</Text>;

  function pick() {
    const shown = list!.slice(0, 30);
    const options = [...shown.map((x) => recordedLabel(x, accounts)), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: kind === 'out' ? 'Money that went out' : 'Money that came in', message: 'Already recorded. No new money is added.', options, cancelButtonIndex: shown.length }, (i) => {
      const tx = shown[i];
      if (tx) onPick(tx);
    });
  }

  return (
    <>
      <Field label={kind === 'out' ? 'Money that went out' : 'Money that came in'}>
        <Button onPress={pick} accessibilityLabel="Pick money already recorded">
          {picked ? recordedLabel(picked, accounts) : 'Pick one…'}
        </Button>
      </Field>
      {picked ? (
        <>
          <Field label={`How much of it (${picked.currency})`}>
            <Input value={amount} onChangeText={onAmount} keyboardType="decimal-pad" accessibilityLabel="How much of it" />
          </Field>
          <Text variant="label" tone="muted">
            All of it is {formatMoney(picked.amountMinor, picked.currency)}
            {freeMinor(picked) < picked.amountMinor ? `, ${formatMoney(freeMinor(picked), picked.currency)} of it is still free (the rest pays back other things)` : ''}
            {leftMinor ? `, and ${formatMoney(leftMinor, currency)} is still left` : ''}. {kind === 'out' ? 'The rest stays spending.' : 'The rest stays as it is.'}
          </Text>
        </>
      ) : null}
    </>
  );
}
