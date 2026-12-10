import { Stack } from 'expo-router';
import { stackScreenOptions } from '@/components/shell/stack-options';
import { useTheme } from '@/theme';

/** Reminders tab (web app): the same screen as More > Reminders. */
export default function RemindersTabLayout() {
  const { colors } = useTheme();
  return (
    <Stack screenOptions={stackScreenOptions(colors)}>
      <Stack.Screen name="index" options={{ title: 'Reminders' }} />
    </Stack>
  );
}
