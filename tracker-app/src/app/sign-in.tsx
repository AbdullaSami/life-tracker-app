import { useState } from 'react';
import { KeyboardAvoidingView, View } from 'react-native';
import { Alert } from '@/lib/dialogs';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSignIn } from '@clerk/expo';
import { Button, Input, Text } from '@/components/ui';
import { useTheme } from '@/theme';

/**
 * Sign in once with a code sent to your email. The session then stays on this iPhone,
 * and Face ID unlocks the app each time (see AppLock). Sign-up is off in Clerk: only your account can sign in.
 */
export default function SignInScreen() {
  const { colors } = useTheme();
  const { signIn } = useSignIn();
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);

  async function sendCode() {
    if (!signIn || !email.trim()) return;
    setBusy(true);
    try {
      const { error } = await signIn.emailCode.sendCode({ emailAddress: email.trim() });
      if (error) throw error;
      setCodeSent(true);
    } catch (e) {
      Alert.alert('Could not send the code', String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode() {
    if (!signIn || !code.trim()) return;
    setBusy(true);
    try {
      const { error } = await signIn.emailCode.verifyCode({ code: code.trim() });
      if (error) throw error;
      if (signIn.status === 'complete') {
        const res = await signIn.finalize();
        if (res.error) throw res.error;
      }
    } catch (e) {
      Alert.alert('Could not sign in', String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 24, gap: 8 }}>
          <Text variant="screen" accessibilityRole="header">
            Life app
          </Text>
          <Text tone="muted">Money, work, learning and tasks in one place.</Text>
        </View>
        <View style={{ paddingHorizontal: 24, paddingBottom: 24, gap: 12 }}>
          {codeSent ? (
            <>
              <Text variant="label" tone="muted">
                {`We sent a code to ${email.trim()}.`}
              </Text>
              <Input
                value={code}
                onChangeText={setCode}
                placeholder="Code from the email"
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                accessibilityLabel="Code from the email"
                autoFocus
              />
              <Button block variant="primary" onPress={verifyCode} disabled={busy || code.trim().length < 6}>
                {busy ? 'Signing in…' : 'Sign in'}
              </Button>
              <Button
                block
                variant="ghost"
                onPress={() => {
                  setCodeSent(false);
                  setCode('');
                }}
                disabled={busy}
              >
                Use another email
              </Button>
            </>
          ) : (
            <>
              <Input
                value={email}
                onChangeText={setEmail}
                placeholder="Email"
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                textContentType="emailAddress"
                accessibilityLabel="Email"
              />
              <Button block variant="primary" icon="mail" onPress={sendCode} disabled={busy || !signIn || !email.includes('@')}>
                {busy ? 'Sending…' : 'Email me a code'}
              </Button>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
