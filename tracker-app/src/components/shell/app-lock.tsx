import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { Button, Icon, Text } from '@/components/ui';
import { useTheme } from '@/theme';

/**
 * Face ID lock over a signed-in app. Locks at launch and whenever the app goes to the background;
 * Face ID (or the iPhone passcode) unlocks it. You sign in with an email code only once.
 * A phone with no Face ID and no passcode is never locked.
 */
export function AppLock({ enabled }: { enabled: boolean }) {
  const { colors } = useTheme();
  // Locked at launch when already signed in; signing in just now does not lock.
  const [locked, setLocked] = useState(enabled);
  const [failed, setFailed] = useState(false);
  const prompting = useRef(false);

  const unlock = useCallback(async () => {
    if (prompting.current) return;
    prompting.current = true;
    try {
      const level = await LocalAuthentication.getEnrolledLevelAsync();
      if (level === LocalAuthentication.SecurityLevel.NONE) {
        setLocked(false);
        return;
      }
      const result = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock Life', fallbackLabel: 'Use passcode' });
      setLocked(!result.success);
      setFailed(!result.success);
    } finally {
      prompting.current = false;
    }
  }, []);

  // Ask for Face ID as soon as the lock shows (launch, or back from the background).
  useEffect(() => {
    if (!enabled || !locked) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void unlock();
    });
    if (AppState.currentState === 'active') void unlock();
    return () => sub.remove();
  }, [enabled, locked, unlock]);

  // Lock again when the app leaves the screen. The Face ID sheet itself only makes it "inactive".
  useEffect(() => {
    if (!enabled) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        setFailed(false);
        setLocked(true);
      }
    });
    return () => sub.remove();
  }, [enabled]);

  if (!enabled || !locked) return null;

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 }]}>
      <Icon name="lock" size={32} color="nile" />
      <Text variant="section" accessibilityRole="header">
        Life is locked
      </Text>
      {failed ? (
        <Text tone="muted" style={{ textAlign: 'center' }}>
          Face ID did not match. Try again or use your passcode.
        </Text>
      ) : null}
      <Button variant="primary" onPress={() => void unlock()}>
        Unlock with Face ID
      </Button>
    </View>
  );
}
