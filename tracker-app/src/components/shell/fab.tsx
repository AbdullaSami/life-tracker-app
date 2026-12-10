import { Platform, Pressable, StyleSheet } from 'react-native';
import { ActionSheetIOS } from '@/lib/dialogs';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/ui';
import { useTheme } from '@/theme';
import { WEB_TAB_BAR_HEIGHT } from '@/lib/paths';

const actions = [
  { label: 'Add expense', href: '/transaction/new' },
  { label: 'Add task', href: '/task/new' },
  { label: 'Add reminder', href: '/reminder/new' },
] as const;

/** Floating + on every tab: add an expense, task or reminder. */
export function Fab() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  function open() {
    if (Platform.OS === 'ios' || Platform.OS === 'web') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: [...actions.map((a) => a.label), 'Cancel'], cancelButtonIndex: actions.length, tintColor: colors.nile },
        (i) => {
          const a = actions[i];
          if (a) router.push(a.href);
        },
      );
    } else {
      router.push(actions[0].href);
    }
  }

  return (
    <Pressable
      onPress={open}
      onLongPress={() => router.push('/transaction/new')}
      accessibilityRole="button"
      accessibilityLabel="Add"
      accessibilityHint="Add an expense, task or reminder. Long press to add an expense."
      style={({ pressed }) => [
        styles.fab,
        { backgroundColor: colors.nile, bottom: (Platform.OS === 'web' ? WEB_TAB_BAR_HEIGHT : 49) + insets.bottom + 18, shadowColor: colors.nile },
        pressed && { opacity: 0.8 },
      ]}
    >
      <Icon name="plus" color="onNile" strokeWidth={2.2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 8 },
  },
});
