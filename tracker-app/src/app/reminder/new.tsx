import { View } from 'react-native';
import { router } from 'expo-router';
import { Button, Empty, Row, Text } from '@/components/ui';
import { useTheme } from '@/theme';

export default function Sheet() {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingHorizontal: 24, paddingTop: 20, gap: 20 }}>
      <Row between>
        <Button variant="ghost" onPress={() => router.back()}>
          Cancel
        </Button>
        <Text variant="section" accessibilityRole="header">
          Add reminder
        </Text>
        <View style={{ width: 64 }} />
      </Row>
      <Empty>{'One-time or repeating, with a push notification.\nBuilt in phase 7.'}</Empty>
    </View>
  );
}
