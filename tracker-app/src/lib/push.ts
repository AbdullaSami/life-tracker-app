import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import type { ApiClient } from '@life/api-client';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/**
 * Ask for permission and send this device's Expo push token to the API.
 * Called once after sign-in. Needs a real device and an EAS project id (eas init).
 */
export async function registerForPush(api: ApiClient): Promise<string | null> {
  if (!Device.isDevice) return null;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) {
    console.warn('Push: no EAS project id yet. Run `npx eas-cli init` in tracker-app.');
    return null;
  }

  const current = await Notifications.getPermissionsAsync();
  const status = current.granted ? 'granted' : (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return null;

  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  await api.pushTokens.register({
    token,
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    deviceName: Device.deviceName ?? undefined,
  });
  return token;
}

/** Whether this device gets notifications. "install": open the app from the Home Screen first (web only). */
export type PushState = 'unsupported' | 'install' | 'denied' | 'off' | 'on';

export async function getPushState(): Promise<PushState> {
  if (!Device.isDevice) return 'unsupported';
  const p = await Notifications.getPermissionsAsync();
  return p.granted ? 'on' : p.canAskAgain ? 'off' : 'denied';
}

/** Ask for permission (from a button press) and register this device. */
export async function enablePush(api: ApiClient): Promise<PushState> {
  await registerForPush(api);
  return getPushState();
}

/** The screen a tapped notification should open, e.g. "/review/<id>". */
export function useOpenedNotificationUrl(): string | undefined {
  const response = Notifications.useLastNotificationResponse();
  const url = response?.notification.request.content.data?.url;
  return typeof url === 'string' ? url : undefined;
}
