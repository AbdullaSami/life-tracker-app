import { Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Tabs } from 'expo-router';
import { Icon, type IconName } from '@/components/ui';
import { Fab } from '@/components/shell/fab';
import { fontFamilies, useTheme } from '@/theme';

const tabs: { name: string; title: string; icon: IconName }[] = [
  { name: 'index', title: 'Home', icon: 'home' },
  { name: 'money', title: 'Money', icon: 'wallet' },
  { name: 'tasks', title: 'Tasks', icon: 'tasks' },
  { name: 'learning', title: 'Learning', icon: 'book' },
  { name: 'more', title: 'More', icon: 'more' },
];

export default function TabsLayout() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  // The web tab bar needs room for icon and label (the native one sizes itself).
  const webTabBar = Platform.OS === 'web' ? { height: 68 + insets.bottom, paddingTop: 8 } : {};
  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.nile,
          tabBarInactiveTintColor: colors.inkMuted,
          tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line, borderTopWidth: 1, ...webTabBar },
          tabBarLabelStyle: { fontFamily: fontFamilies[400], fontSize: 11, lineHeight: 14 },
          sceneStyle: { backgroundColor: colors.bg },
        }}
      >
        {tabs.map((t) => (
          <Tabs.Screen
            key={t.name}
            name={t.name}
            options={{
              title: t.title,
              tabBarIcon: ({ focused }) => <Icon name={t.icon} color={focused ? 'nile' : 'inkMuted'} />,
            }}
          />
        ))}
      </Tabs>
      <Fab />
    </View>
  );
}
