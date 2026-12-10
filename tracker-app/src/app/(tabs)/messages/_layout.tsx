import { Stack } from 'expo-router';
import { stackScreenOptions } from '@/components/shell/stack-options';
import { useTheme } from '@/theme';

/** Messages tab (web app): the same screens as More > Messages. */
export default function MessagesTabLayout() {
  const { colors } = useTheme();
  return (
    <Stack screenOptions={stackScreenOptions(colors)}>
      <Stack.Screen name="index" options={{ title: 'Messages' }} />
      <Stack.Screen name="[id]" options={{ title: 'Message' }} />
    </Stack>
  );
}
