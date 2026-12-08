import { View } from 'react-native';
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
  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.nile,
          tabBarInactiveTintColor: colors.inkMuted,
          tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line, borderTopWidth: 1 },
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
