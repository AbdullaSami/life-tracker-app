import { Pressable } from 'react-native';
import { Icon } from '@/components/ui';
import { useHideBalances } from '@/lib/preferences';

/** Eye button: show or hide account balances (remembered on this device). */
export function BalanceToggle() {
  const [hidden, setHidden] = useHideBalances();
  return (
    <Pressable
      onPress={() => setHidden(!hidden)}
      hitSlop={10}
      accessibilityRole="switch"
      accessibilityState={{ checked: !hidden }}
      accessibilityLabel={hidden ? 'Show balances' : 'Hide balances'}
      style={({ pressed }) => pressed && { opacity: 0.6 }}
    >
      <Icon name={hidden ? 'eye-off' : 'eye'} size={20} color="nile" />
    </Pressable>
  );
}

/** Balance text, or dots when balances are hidden: "19,315 EGP" / "••••• EGP" */
export function maskedMoney(text: string, currency: string, hidden: boolean): string {
  return hidden ? `••••• ${currency}` : text;
}
