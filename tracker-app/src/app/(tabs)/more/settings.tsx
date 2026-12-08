import { Alert } from 'react-native';
import { useClerk, useUser } from '@clerk/expo';
import { Button, Empty, ListRow, Panel, Screen, Section } from '@/components/ui';

export default function SettingsScreen() {
  const { user } = useUser();
  const { signOut } = useClerk();

  function confirmSignOut() {
    Alert.alert('Sign out?', 'Data saved on this iPhone for offline use is removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => signOut() },
    ]);
  }

  return (
    <Screen>
      <Section title="Profile">
        <Panel list>
          <ListRow label="Name" value={user?.fullName ?? '—'} />
          <ListRow label="Email" value={user?.primaryEmailAddress?.emailAddress ?? '—'} />
        </Panel>
      </Section>
      <Section title="Notifications and API keys">
        <Panel>
          <Empty>{'Notifications per module and API keys for Shortcuts.\nBuilt in phase 8.'}</Empty>
        </Panel>
      </Section>
      <Button variant="danger" block onPress={confirmSignOut}>
        Sign out
      </Button>
    </Screen>
  );
}
