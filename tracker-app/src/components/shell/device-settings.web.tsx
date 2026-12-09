import { useEffect, useState } from 'react';
import { Alert } from '@/lib/dialogs';
import { Button, ListRow, Panel, Section, Switch, Text } from '@/components/ui';
import { useApi } from '@/lib/api';
import { enablePush, getPushState, isStandalone, type PushState } from '@/lib/push.web';
import { turnWebLockOff, turnWebLockOn, webLockAvailable, webLockOn } from '@/lib/web-lock';

const pushLabel: Record<PushState, string> = {
  on: 'On',
  off: 'Off',
  denied: 'Blocked in iPhone Settings',
  install: 'Add to Home Screen first',
  unsupported: 'Not supported here',
};

/** "This iPhone": web push and the Face ID lock, which belong to this device, not your account. */
export function DeviceSettings() {
  const api = useApi();
  const [push, setPush] = useState<PushState | null>(null);
  const [lockAvailable, setLockAvailable] = useState(false);
  const [lock, setLock] = useState(webLockOn);
  const [busy, setBusy] = useState(false);
  const standalone = isStandalone();

  useEffect(() => {
    let live = true;
    void getPushState().then((s) => live && setPush(s));
    void webLockAvailable().then((a) => live && setLockAvailable(a));
    return () => {
      live = false;
    };
  }, []);

  async function turnOnPush() {
    setBusy(true);
    try {
      const state = await enablePush(api);
      setPush(state);
      if (state === 'denied') Alert.alert('Notifications are blocked', 'Turn them on in the iPhone Settings app → Notifications → Life.');
    } catch (e) {
      Alert.alert('Could not turn on notifications', String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  }

  async function setFaceIdLock(on: boolean) {
    if (!on) {
      turnWebLockOff();
      setLock(false);
      return;
    }
    try {
      await turnWebLockOn();
      setLock(true);
    } catch (e) {
      Alert.alert('Face ID was not set up', String((e as Error).message ?? e));
    }
  }

  return (
    <Section title="This iPhone">
      {!standalone ? (
        <Panel>
          <Text variant="bodyMedium">Add Life to your Home Screen</Text>
          <Text tone="muted">
            {'In Safari, tap Share, then Add to Home Screen. Open Life from its icon: notifications only work there.'}
          </Text>
        </Panel>
      ) : null}
      <Panel list>
        <ListRow
          label="Notifications"
          value={push === 'off' ? undefined : push ? pushLabel[push] : '…'}
          right={
            push === 'off' ? (
              <Button size="sm" variant="primary" onPress={() => void turnOnPush()} disabled={busy}>
                {busy ? 'Turning on…' : 'Turn on'}
              </Button>
            ) : undefined
          }
        />
        <ListRow
          label="Face ID lock"
          value={lockAvailable ? undefined : 'Not available here'}
          right={lockAvailable ? <Switch value={lock} onValueChange={(v) => void setFaceIdLock(v)} label="Face ID lock" /> : undefined}
        />
      </Panel>
      <Text variant="label" tone="muted">
        Face ID locks Life when you open it and whenever you leave it.
      </Text>
    </Section>
  );
}
