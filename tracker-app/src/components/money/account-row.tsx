import { View } from 'react-native';
import { formatMoney, type Account, type Bank } from '@life/domain';
import { Badge, LogoChip, PressableLink, Text } from '@/components/ui';
import { accountChip, bankShort } from '@/lib/money';
import { makeStyles } from '@/theme';

/** One account with its balance. Tap to see its transactions. */
export function AccountRow({ account, banks, hidden = false }: { account: Account; banks?: Bank[]; hidden?: boolean }) {
  const s = useStyles();
  const bank = banks?.find((b) => b.id === account.bankId);
  const title = account.last4 ? `${account.name} ••${account.last4}` : account.name;
  // The bank name only when the account name does not already say it ("CIB current" -> "EGP")
  const short = bankShort(bank);
  const bankName = bank && !(short && account.name.toLowerCase().includes(short.toLowerCase())) ? bank.name : undefined;
  const kindName = account.kind === 'wallet' ? 'Wallet' : undefined;
  const meta = [bankName ?? kindName, account.currency, account.cardLast4 ? `card ••${account.cardLast4}` : undefined]
    .filter(Boolean)
    .join(' · ');
  const balance = hidden ? `••••• ${account.currency}` : formatMoney(account.balanceMinor, account.currency);
  return (
    <PressableLink
      href={{ pathname: '/money/transactions', params: { accountId: account.id } }}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${hidden ? 'balance hidden' : `balance ${balance}`}. Show transactions`}
      style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}
    >
      <LogoChip label={accountChip(account, banks)} tone={account.kind === 'cash' || account.kind === 'wallet' ? 'neutral' : account.isSavings ? 'brass' : 'lapis'} src={bank?.logoUrl} />
      <View style={s.text}>
        <Text numberOfLines={1}>{title}</Text>
        <Text variant="label" tone="muted" numberOfLines={1}>
          {meta}
        </Text>
      </View>
      <View style={s.right}>
        <Text variant="bodyMedium" tone={!hidden && account.balanceMinor < 0 ? 'coral' : hidden ? 'muted' : 'ink'} numberOfLines={1}>
          {balance}
        </Text>
        {account.isSavings ? <Badge tone="brass">Savings</Badge> : null}
      </View>
    </PressableLink>
  );
}

/** Bank accounts and cards first, then wallets, then cash; keeps the order they were added in. */
export function sortAccounts(accounts: Account[]): Account[] {
  const rank = { bank: 0, card: 0, wallet: 1, cash: 2 } as const;
  return [...accounts].sort((a, b) => rank[a.kind] - rank[b.kind]);
}

/** Balance per currency across accounts: [{ currency: "EGP", totalMinor }], EGP first. */
export function totalsByCurrency(accounts: Account[]): { currency: string; totalMinor: number }[] {
  const totals = new Map<string, number>();
  for (const a of accounts) totals.set(a.currency, (totals.get(a.currency) ?? 0) + a.balanceMinor);
  return [...totals.entries()].map(([currency, totalMinor]) => ({ currency, totalMinor })).sort((a, b) => (a.currency === 'EGP' ? -1 : b.currency === 'EGP' ? 1 : a.currency.localeCompare(b.currency)));
}

const useStyles = makeStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  right: { alignItems: 'flex-end', gap: 4 },
}));
