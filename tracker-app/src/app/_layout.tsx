import { useEffect } from 'react';
import { Platform } from 'react-native';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, router, type Href } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { ClerkProvider, useAuth } from '@clerk/expo';
import { tokenCache } from '@clerk/expo/token-cache';
import { IBMPlexSans_400Regular, IBMPlexSans_500Medium, IBMPlexSans_600SemiBold, useFonts } from '@expo-google-fonts/ibm-plex-sans';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { config } from '@/lib/config';
import { QueryProvider, clearQueryCache } from '@/lib/query';
import { useApi } from '@/lib/api';
import { registerForPush, useOpenedNotificationUrl } from '@/lib/push';
import { personalBuild } from '@/lib/runtime';
import { AppLock } from '@/components/shell/app-lock';
import { fontFamilies, useTheme } from '@/theme';

SplashScreen.preventAutoHideAsync();


export default function RootLayout() {
  const [fontsLoaded] = useFonts({ IBMPlexSans_400Regular, IBMPlexSans_500Medium, IBMPlexSans_600SemiBold });

  if (!config.clerkPublishableKey) {
    throw new Error('Set EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY in tracker-app/.env.local (see .env.example)');
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ClerkProvider publishableKey={config.clerkPublishableKey} tokenCache={Platform.OS === 'web' ? undefined : tokenCache}>
        <QueryProvider>{fontsLoaded ? <RootStack /> : null}</QueryProvider>
      </ClerkProvider>
    </GestureHandlerRootView>
  );
}

function RootStack() {
  const auth = useAuth();
  // Development only (EXPO_PUBLIC_DEV_SKIP_AUTH=1 with the dashboard on DEV_SKIP_AUTH=1): no sign-in.
  const isLoaded = config.devSkipAuth || auth.isLoaded;
  const isSignedIn = config.devSkipAuth || auth.isSignedIn;
  const { colors, dark } = useTheme();
  const api = useApi();

  useEffect(() => {
    if (isLoaded) SplashScreen.hideAsync();
  }, [isLoaded]);

  // Register this device for push once signed in; clear the offline cache on sign out.
  useEffect(() => {
    if (!isLoaded) return;
    if (isSignedIn && !personalBuild) registerForPush(api).catch((e) => console.warn('Push registration failed', e));
    else clearQueryCache();
  }, [isLoaded, isSignedIn, api]);

  // Tapping a push opens its screen, e.g. a bill due in 3 days opens that bill.
  const openedUrl = useOpenedNotificationUrl();
  useEffect(() => {
    if (isSignedIn && openedUrl?.startsWith('/')) router.push(openedUrl as Href);
  }, [openedUrl, isSignedIn]);

  if (!isLoaded) return null;

  const base = dark ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: { ...base.colors, primary: colors.nile, background: colors.bg, card: colors.surface, text: colors.ink, border: colors.line },
  };

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
          headerTitleStyle: { fontFamily: fontFamilies[600] },
        }}
      >
        <Stack.Protected guard={!!isSignedIn}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="transaction/new" options={{ presentation: 'formSheet', sheetGrabberVisible: true, sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="transaction/[id]" options={{ presentation: 'formSheet', sheetGrabberVisible: true, sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="owed/new" options={{ presentation: 'formSheet', sheetGrabberVisible: true, sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="owed/[expenseId]" options={{ presentation: 'formSheet', sheetGrabberVisible: true, sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="debt/new" options={{ presentation: 'formSheet', sheetGrabberVisible: true, sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="debt/[id]" options={{ presentation: 'formSheet', sheetGrabberVisible: true, sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="review/[id]" options={{ presentation: 'formSheet', sheetGrabberVisible: true, sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="task/new" options={{ presentation: 'formSheet', sheetGrabberVisible: true, sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="project/[id]" options={{ presentation: 'formSheet', sheetGrabberVisible: true, sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="reminder/new" options={{ presentation: 'formSheet', sheetGrabberVisible: true, sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="subscription/[id]" options={{ presentation: 'formSheet', sheetGrabberVisible: true, sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="subscription/edit" options={{ presentation: 'formSheet', sheetGrabberVisible: true, sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="course/new" options={{ presentation: 'formSheet', sheetGrabberVisible: true, sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="course/[id]" options={{ presentation: 'formSheet', sheetGrabberVisible: true, sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="statement" options={{ presentation: 'formSheet', sheetGrabberVisible: true, sheetAllowedDetents: [0.7, 0.92] }} />
          <Stack.Screen name="cash-check" options={{ presentation: 'formSheet', sheetGrabberVisible: true, sheetAllowedDetents: [0.92] }} />
        </Stack.Protected>
        <Stack.Protected guard={!isSignedIn}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
      </Stack>
      <AppLock enabled={!!isSignedIn} />
    </ThemeProvider>
  );
}
