import { Share, View } from 'react-native';
import { ActionSheetIOS, Alert } from '@/lib/dialogs';
import { useClerk, useUser } from '@clerk/expo';
import { apiKeyScopeLabel, apiKeyScopes, apiKeyScopeUse, keyHint, notificationSettings, shortWhen, type ApiKey, type ApiKeyScope } from '@life/domain';
import { Button, Empty, ListRow, Panel, Screen, Section, Switch, Text } from '@/components/ui';
import { DeviceSettings } from '@/components/shell/device-settings';
import { phoneTz } from '@/lib/tasks';
import { useApiKeys, useCreateApiKey, useRevokeApiKey, useSetNotification, useSettings } from '@/lib/settings';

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
      <DeviceSettings />
      <Notifications />
      <Shortcuts />
      <Section title="App">
        <Panel list>
          <ListRow label="Appearance" value="System" />
          <ListRow label="Base currency" value="EGP" />
          <ListRow label="Banks and accounts" value="Managed on the web dashboard" />
        </Panel>
      </Section>
      <Button variant="danger" block onPress={confirmSignOut}>
        Sign out
      </Button>
    </Screen>
  );
}

function Notifications() {
  const settings = useSettings();
  const set = useSetNotification();
  const on = settings.data?.notifications;

  return (
    <Section title="Notifications">
      <Panel list>
        {notificationSettings.map((n) => (
          <ListRow
            key={n.module}
            label={n.label}
            right={<Switch value={on ? on[n.module] !== false : true} onValueChange={(v) => set.mutate({ module: n.module, on: v })} label={n.label} />}
          />
        ))}
      </Panel>
      {set.isError ? (
        <Text variant="label" tone="coral">
          Could not save. Check your connection and try again.
        </Text>
      ) : null}
    </Section>
  );
}

/** "Key ••3f9a · can only add transactions · used today at 13:42" */
function keyLine(k: ApiKey, tz: string): string {
  const can = k.scopes.length === 1 ? apiKeyScopeLabel[k.scopes[0]!] : `${k.scopes.length} permissions`;
  const used = k.lastUsedAt ? `used ${usedWhen(k.lastUsedAt, tz)}` : 'never used';
  return `Key ${keyHint(k.prefix)} · ${can} · ${used}`;
}

function usedWhen(iso: string, tz: string): string {
  const w = shortWhen(iso, tz);
  return /^\d{1,2}:\d{2}$/.test(w) ? `today at ${w}` : w.toLowerCase() === 'yesterday' ? 'yesterday' : w;
}

function Shortcuts() {
  const keys = useApiKeys();
  const create = useCreateApiKey();
  const revoke = useRevokeApiKey();
  const tz = phoneTz;
  const live = (keys.data ?? []).filter((k) => !k.revokedAt);

  function confirmRevoke(k: ApiKey) {
    Alert.alert(`Revoke “${k.name}”?`, `Shortcuts using ${keyHint(k.prefix)} stop working at once.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Revoke', style: 'destructive', onPress: () => revoke.mutate(k.id, { onError: (e) => Alert.alert('Could not revoke', e.message) }) },
    ]);
  }

  function newKey() {
    const options = apiKeyScopes.map((s) => `${apiKeyScopeUse[s]}: ${apiKeyScopeLabel[s]}`);
    ActionSheetIOS.showActionSheetWithOptions({ title: 'What can the key do?', options: [...options, 'Cancel'], cancelButtonIndex: options.length }, (i) => {
      const scope = apiKeyScopes[i];
      if (scope) askName(scope);
    });
  }

  function askName(scope: ApiKeyScope) {
    Alert.prompt(
      'Name the key',
      'For example the Shortcut that will use it.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Create',
          onPress: (name?: string) =>
            create.mutate(
              { name: name?.trim() || `${apiKeyScopeUse[scope]} Shortcut`, scopes: [scope] },
              {
                onSuccess: (k) =>
                  Alert.alert('Copy the key now', 'It is shown once. Share it to Notes or copy it, then paste it into the Shortcut’s X-Api-Key header.', [
                    { text: 'Share or copy', onPress: () => void Share.share({ message: k.secret }) },
                    { text: 'Done', style: 'cancel' },
                  ]),
                onError: (e) => Alert.alert('Could not create the key', e.message),
              },
            ),
        },
      ],
      'plain-text',
      `${apiKeyScopeUse[scope]} Shortcut`,
    );
  }

  return (
    <Section title="Shortcuts">
      <Panel list>
        {keys.isPending ? (
          <Empty>Loading keys…</Empty>
        ) : live.length === 0 ? (
          <Empty>{'No keys yet.\nCreate one for the Bank SMS Shortcut.'}</Empty>
        ) : (
          live.map((k) => (
            <View key={k.id}>
              <ListRow label={k.name} onPress={() => confirmRevoke(k)} value="Revoke" />
              <Text variant="label" tone="muted" style={{ paddingHorizontal: 16, paddingBottom: 12, marginTop: -6 }}>
                {keyLine(k, tz)}
              </Text>
            </View>
          ))
        )}
      </Panel>
      <Button block onPress={newKey} disabled={create.isPending}>
        {create.isPending ? 'Creating…' : 'New key'}
      </Button>
    </Section>
  );
}
