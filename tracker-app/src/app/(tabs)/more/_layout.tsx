import { Stack } from 'expo-router';
import { stackScreenOptions } from '@/components/shell/stack-options';
import { useTheme } from '@/theme';

/** Stack inside the More tab: pushed screens get a back button in nile. */
export default function MoreLayout() {
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={stackScreenOptions(colors)}
    >
      <Stack.Screen name="index" options={{ headerShown: false, title: 'More' }} />
      <Stack.Screen name="subscriptions" options={{ title: 'Subscriptions and bills' }} />
      <Stack.Screen name="review-inbox" options={{ title: 'Review inbox' }} />
      <Stack.Screen name="messages/index" options={{ title: 'Messages' }} />
      <Stack.Screen name="messages/[id]" options={{ title: 'Message' }} />
      <Stack.Screen name="work-days" options={{ title: 'Work days' }} />
      <Stack.Screen name="reminders" options={{ title: 'Reminders' }} />
      <Stack.Screen name="settings" options={{ title: 'Settings' }} />
      <Stack.Screen name="design" options={{ title: 'Design system' }} />
    </Stack>
  );
}
