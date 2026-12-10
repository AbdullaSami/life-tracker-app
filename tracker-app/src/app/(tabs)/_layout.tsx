import { Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Tabs } from 'expo-router';
import { Icon, type IconName } from '@/components/ui';
import { Fab } from '@/components/shell/fab';
import { useMessageCounts } from '@/lib/messages';
import { isWebTabs, WEB_TAB_BAR_HEIGHT } from '@/lib/paths';
import { fontFamilies, useTheme } from '@/theme';

/** `webOnly` tabs show in the web app only; the native app keeps them under More. */
const tabs: { name: string; title: string; icon: IconName; webOnly?: boolean }[] = [
  { name: 'index', title: 'Home', icon: 'home' },
  { name: 'money', title: 'Money', icon: 'wallet' },
  { name: 'tasks', title: 'Tasks', icon: 'tasks' },
  { name: 'reminders', title: 'Reminders', icon: 'bell', webOnly: true },
  { name: 'messages', title: 'Messages', icon: 'mail', webOnly: true },
  { name: 'learning', title: 'Learning', icon: 'book' },
  { name: 'more', title: 'More', icon: 'more' },
];

export default function TabsLayout() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const newMessages = useMessageCounts().data?.new ?? 0;
  // Web: a taller bar with icon and label sitting near its top edge.
  const webTabBar = Platform.OS === 'web' ? { height: WEB_TAB_BAR_HEIGHT + insets.bottom, paddingTop: 4 } : {};
  const webTabItem = Platform.OS === 'web' ? { justifyContent: 'flex-start' as const, paddingTop: 2 } : undefined;
  // Seven tabs on the web: a slightly smaller label so "Reminders" and "Messages" fit a phone's width.
  const labelSize = Platform.OS === 'web' ? { fontSize: 10, lineHeight: 13, letterSpacing: -0.3 } : { fontSize: 11, lineHeight: 14 };
  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.nile,
          tabBarInactiveTintColor: colors.inkMuted,
          tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line, borderTopWidth: 1, ...webTabBar },
          tabBarItemStyle: webTabItem,
          tabBarLabelStyle: { fontFamily: fontFamilies[400], ...labelSize },
          tabBarBadgeStyle: { backgroundColor: colors.nile, color: colors.onNile, fontFamily: fontFamilies[500], fontSize: 10 },
          sceneStyle: { backgroundColor: colors.bg },
        }}
      >
        {tabs.map((t) => (
          <Tabs.Screen
            key={t.name}
            name={t.name}
            options={{
              title: t.title,
              // Hidden from the native tab bar (still reachable under More there)
              href: t.webOnly && !isWebTabs ? null : undefined,
              tabBarBadge: t.name === 'messages' && newMessages > 0 ? newMessages : undefined,
              tabBarIcon: ({ focused }) => <Icon name={t.icon} color={focused ? 'nile' : 'inkMuted'} />,
            }}
          />
        ))}
      </Tabs>
      <Fab />
    </View>
  );
}
