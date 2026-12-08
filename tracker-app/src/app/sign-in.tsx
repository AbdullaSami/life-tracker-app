import { useState } from 'react';
import { Alert, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as AppleAuthentication from 'expo-apple-authentication';
import { useSignIn } from '@clerk/expo';
import { useSignInWithApple } from '@clerk/expo/apple';
import { Button, Text } from '@/components/ui';
import { radius, useTheme } from '@/theme';

/** Sign in with Apple or a passkey. Sign-up is turned off in Clerk: only your account can sign in. */
export default function SignInScreen() {
  const { colors, dark } = useTheme();
  const { startAppleAuthenticationFlow } = useSignInWithApple();
  const { signIn } = useSignIn();
  const [busy, setBusy] = useState(false);

  async function withApple() {
    setBusy(true);
    try {
      const { createdSessionId, setActive } = await startAppleAuthenticationFlow();
      if (createdSessionId && setActive) await setActive({ session: createdSessionId });
    } catch (e) {
      if ((e as { code?: string }).code !== 'ERR_REQUEST_CANCELED') Alert.alert('Could not sign in with Apple', String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  }

  async function withPasskey() {
    if (!signIn) return;
    setBusy(true);
    try {
      const { error } = await signIn.passkey({ flow: 'discoverable' });
      if (error) throw error;
      if (signIn.status === 'complete') {
        const res = await signIn.finalize();
        if (res.error) throw res.error;
      }
    } catch (e) {
      Alert.alert('Could not sign in with a passkey', String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 24, gap: 8 }}>
        <Text variant="screen" accessibilityRole="header">
          Life app
        </Text>
        <Text tone="muted">Money, work, learning and tasks in one place.</Text>
      </View>
      <View style={{ paddingHorizontal: 24, paddingBottom: 24, gap: 12 }}>
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
          buttonStyle={dark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={radius.md}
          style={{ height: 50, opacity: busy ? 0.5 : 1 }}
          onPress={busy ? () => {} : withApple}
        />
        <Button block icon="key" onPress={withPasskey} disabled={busy || !signIn}>
          Sign in with a passkey
        </Button>
      </View>
    </SafeAreaView>
  );
}
