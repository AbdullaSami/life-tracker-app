import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Icon, Text } from '@/components/ui';
import { unlockWithFaceId, webLockOn } from '@/lib/web-lock';
import { useTheme } from '@/theme';

/**
 * Face ID lock for the web app (turn it on in Settings → This iPhone). Locks at launch and
 * whenever the app is left; Face ID unlocks it. Same screen as the iPhone app's lock.
 */
export function AppLock({ enabled }: { enabled: boolean }) {
  const { colors } = useTheme();
  const [locked, setLocked] = useState(() => enabled && webLockOn());
  const [failed, setFailed] = useState(false);
  const prompting = useRef(false);

  const unlock = useCallback(async () => {
    if (prompting.current) return;
    prompting.current = true;
    try {
      const ok = await unlockWithFaceId();
      setLocked(!ok);
      setFailed(!ok);
    } finally {
      prompting.current = false;
    }
  }, []);

  // Try Face ID as soon as the lock shows. Safari may want a tap first: the button is there for that.
  useEffect(() => {
    if (enabled && locked) void unlock();
  }, [enabled, locked, unlock]);

  // Lock again when the app is left (home screen, app switcher, screen off).
  useEffect(() => {
    if (!enabled) return;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden' && webLockOn()) {
        setFailed(false);
        setLocked(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [enabled]);

  if (!enabled || !locked) return null;

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, zIndex: 1000 }]}>
      <Icon name="lock" size={32} color="nile" />
      <Text variant="section" accessibilityRole="header">
        Life is locked
      </Text>
      {failed ? (
        <Text tone="muted" style={{ textAlign: 'center' }}>
          Face ID did not match. Try again.
        </Text>
      ) : null}
      <Button variant="primary" onPress={() => void unlock()}>
        Unlock with Face ID
      </Button>
    </View>
  );
}
